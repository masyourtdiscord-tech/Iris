// The template sets of other games (cb_*, cs13_*) in a finished package: none in a public build, all of this machine's in a full one. Used by dist.mjs for every system.
import fs from 'node:fs';
export function checkPack({ asarFile, list, full, here, exists = fs.existsSync }) {
  const lines = []; if (!exists(asarFile)) return { lines, error: 'no package found at ' + asarFile + ', it could not be checked. Do not publish it.' };
  const packed = list(asarFile);
  for (const set of ['cb_', 'cs13_']) {
    const files = packed.filter(f => new RegExp(`[\\\\/]guns[\\\\/]${set}[^\\\\/]+([\\\\/]|$)`).test(f)), n = files.filter(f => /[\\/]meta\.json$/.test(f)).length;
    lines.push(`${n} ${set} template(s) in the package`);
    if (!full && files.length) return { lines, error: `the PUBLIC build contains ${set} templates (${files.length} entries). Do not publish it.` };
    if (full && n !== here(set)) return { lines, error: `the full build contains ${n} of the ${here(set)} ${set} templates on this machine (the file list is wrong).` };
  }
  return { lines, error: null };
}
