import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const PROFILE = {
  id: '22222222-2222-4222-8222-222222222222',
  nome: 'Professor Teste',
  usuario: 'professor.teste',
  email: null,
  role: 'professor',
};

type Options = {
  functionError?: boolean;
  functionSession?: boolean;
  directError?: boolean;
};

function loadLogin(options: Options = {}) {
  const calls = { invoke: 0, setSession: 0, direct: 0, signOut: 0 };
  const authUser = {
    id: PROFILE.id,
    app_metadata: { must_change_password: true },
    user_metadata: {},
  };
  const db = {
    functions: {
      invoke: async () => {
        calls.invoke += 1;
        if (options.functionError) {
          return {
            data: null,
            error: {
              name: 'FunctionsHttpError',
              message: 'Usuário ou senha inválidos.',
              context: new Response(JSON.stringify({ error: 'Usuário ou senha inválidos.' }), { status: 401 }),
            },
          };
        }
        return {
          data: options.functionSession === false ? {} : {
            access_token: 'access-token',
            refresh_token: 'refresh-token',
            must_change_password: true,
          },
          error: null,
        };
      },
    },
    auth: {
      setSession: async () => {
        calls.setSession += 1;
        return { data: { user: authUser }, error: null };
      },
      signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
        calls.direct += 1;
        if (options.directError || email !== 'professor.teste@login.invalid' || password !== 'orbit@123') {
          return { data: { user: null }, error: new Error('Invalid login credentials') };
        }
        return { data: { user: authUser }, error: null };
      },
      signOut: async () => {
        calls.signOut += 1;
        return { error: null };
      },
    },
    from: (table: string) => {
      if (table !== 'usuarios') throw new Error('Tabela inesperada');
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: { ...PROFILE }, error: null }),
      };
      return query;
    },
  };

  const source = readFileSync('public/app/app.js', 'utf8');
  const start = source.indexOf('async function invokeFunction');
  const end = source.indexOf('\nasync function enterApplication');
  if (start < 0 || end < 0) throw new Error('Funções de acesso não encontradas');
  const context = { db, console: { error: () => undefined }, Response };
  vm.runInNewContext(`${source.slice(start, end)}\nglobalThis.testLogin = login;`, context) as void;

  return {
    calls,
    login: (context as typeof context & { testLogin: (user: string, password: string) => Promise<typeof PROFILE & { must_change_password?: boolean }> }).testLogin,
  };
}

describe('entrada de contas criadas pelo Orbita', () => {
  it('entra pelo e-mail interno quando smooth-function rejeita a senha redefinida', async () => {
    const { login, calls } = loadLogin({ functionError: true });
    const profile = await login('professor.teste', 'orbit@123');

    expect(profile.usuario).toBe('professor.teste');
    expect(profile.must_change_password).toBe(true);
    expect(calls.invoke).toBe(1);
    expect(calls.direct).toBe(1);
    expect(calls.setSession).toBe(0);
  });

  it('mantém a sessão da smooth-function quando ela funciona', async () => {
    const { login, calls } = loadLogin();
    const profile = await login('professor.teste', 'orbit@123');

    expect(profile.usuario).toBe('professor.teste');
    expect(calls.setSession).toBe(1);
    expect(calls.direct).toBe(0);
  });

  it('continua recusando quando as duas validações rejeitam a senha', async () => {
    const { login, calls } = loadLogin({ functionError: true, directError: true });

    await expect(login('professor.teste', 'orbit@123')).rejects.toThrow('Usuário ou senha inválidos.');
    expect(calls.direct).toBe(1);
    expect(calls.signOut).toBe(0);
  });
});
