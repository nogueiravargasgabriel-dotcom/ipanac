import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const TEACHER_ID = '22222222-2222-4222-8222-222222222222';

type MockOptions = {
  role?: string;
  targetProfile?: Record<string, unknown> | null;
  targetAuthUser?: Record<string, unknown> | null;
};

function loadCleverTask(options: MockOptions = {}) {
  const updates: Array<{ id: string; input: Record<string, any> }> = [];
  const creates: Array<Record<string, any>> = [];
  const profiles = [
    { id: ADMIN_ID, role: options.role ?? 'admin' },
    ...(options.targetProfile === null ? [] : [options.targetProfile ?? {
      id: TEACHER_ID,
      nome: 'Professor Teste',
      usuario: 'professor.teste',
    }]),
  ];
  const targetAuthUser = options.targetAuthUser === null ? null : options.targetAuthUser ?? {
    id: TEACHER_ID,
    app_metadata: { provider: 'email' },
    user_metadata: { nome: 'Professor Teste' },
  };

  const client = {
    auth: {
      getUser: async () => ({ data: { user: { id: ADMIN_ID } }, error: null }),
      admin: {
        getUserById: async () => ({ data: { user: targetAuthUser }, error: targetAuthUser ? null : new Error('not found') }),
        updateUserById: async (id: string, input: Record<string, any>) => {
          updates.push({ id, input });
          return { data: { user: { id } }, error: null };
        },
        createUser: async (input: Record<string, any>) => {
          creates.push(input);
          return { data: { user: { id: input['id'] } }, error: null };
        },
      },
    },
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: profiles.shift() ?? null, error: null }),
      };
      return query;
    },
  };

  let handler: (request: Request) => Promise<Response> = async () => {
    throw new Error('Função não registrada');
  };
  const source = readFileSync('reference/edge-functions/function-2.ts', 'utf8')
    .replace(
      'import { createClient } from "npm:@supabase/supabase-js@2";',
      'const createClient = globalThis.__createClient;',
    );
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;

  vm.runInNewContext(compiled, {
    __createClient: () => client,
    Deno: {
      serve: (callback: typeof handler) => { handler = callback; },
      env: { get: (name: string) => ({
        SUPABASE_URL: 'https://example.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'test-only',
      })[name] },
    },
    Request,
    Response,
    console: { error: () => undefined },
  });

  return { handler, updates, creates };
}

function request(body: Record<string, unknown>) {
  return new Request('https://example.supabase.co/functions/v1/clever-task', {
    method: 'POST',
    headers: { Authorization: 'Bearer valid-token', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('redefinição administrativa de senha', () => {
  it('usa exatamente orbit@123 e exige troca no próximo acesso', async () => {
    const { handler, updates } = loadCleverTask();
    const response = await handler(request({ acao: 'resetar_senha', usuario_id: TEACHER_ID }));

    expect(response.status).toBe(200);
    expect(updates).toHaveLength(1);
    expect(updates[0]?.id).toBe(TEACHER_ID);
    expect(updates[0]?.input['password']).toBe('orbit@123');
    expect(updates[0]?.input['app_metadata']).toEqual({ provider: 'email', must_change_password: true });
    expect(updates[0]?.input['user_metadata']).toEqual({ nome: 'Professor Teste', must_change_password: true });
    expect(updates[0]?.input).not.toHaveProperty('senha');
  });

  it('recusa professor mesmo com um token válido', async () => {
    const { handler, updates } = loadCleverTask({ role: 'professor' });
    const response = await handler(request({ acao: 'resetar_senha', usuario_id: TEACHER_ID }));

    expect(response.status).toBe(403);
    expect(updates).toHaveLength(0);
  });

  it('não altera senha quando o educador não existe', async () => {
    const { handler, updates } = loadCleverTask({ targetProfile: null });
    const response = await handler(request({ acao: 'resetar_senha', usuario_id: TEACHER_ID }));

    expect(response.status).toBe(404);
    expect(updates).toHaveLength(0);
  });

  it('restaura uma conta Auth ausente com o mesmo UUID e orbit@123', async () => {
    const { handler, updates, creates } = loadCleverTask({ targetAuthUser: null });
    const response = await handler(request({ acao: 'resetar_senha', usuario_id: TEACHER_ID }));
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.recovered).toBe(true);
    expect(updates).toHaveLength(0);
    expect(creates).toHaveLength(1);
    expect(creates[0]?.['id']).toBe(TEACHER_ID);
    expect(creates[0]?.['email']).toBe('professor.teste@login.invalid');
    expect(creates[0]?.['password']).toBe('orbit@123');
    expect(creates[0]?.['email_confirm']).toBe(true);
    expect(creates[0]?.['app_metadata']).toEqual({ must_change_password: true });
  });

  it('recusa identificadores inválidos antes de consultar a conta', async () => {
    const { handler, updates } = loadCleverTask();
    const response = await handler(request({ acao: 'resetar_senha', usuario_id: 'qualquer-id' }));

    expect(response.status).toBe(400);
    expect(updates).toHaveLength(0);
  });
});
