import type { CompileInput, CompileResult } from './types.js';
export type * from './types.js';

export async function compileProject(_input: CompileInput): Promise<CompileResult> {
  throw new Error('compileProject ainda não implementado');
}
