import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync(process.execPath,[resolve(root,'test-pda-source.cjs')],{stdio:'inherit'});
const canonical=await readFile(resolve(root,'Renegade-HQ.user.js'),'utf8');
const begin='// BEGIN OWNER CHAIN',end='// END OWNER CHAIN';
if(canonical.split(begin).length!==2||canonical.split(end).length!==2)throw Error('Invalid owner module boundaries');
const first=canonical.indexOf(begin),last=canonical.indexOf(end)+end.length;
for(const [name,branch] of [['owner','main'],['pilot','pilot/kuk97-armory'],['beta','beta']]){
 const body=name==='owner'?canonical:canonical.slice(0,first)+'function watchAccess(){return false}'+canonical.slice(last);
 const script=body.replace(/^(\/\/ @(?:updateURL|downloadURL)\s+https:\/\/raw\.githubusercontent\.com\/kukulies\/Renegade-HQ\/)main\//gm,'$1'+branch+'/');
 const directory=resolve(root,'dist',name);
 await mkdir(directory,{recursive:true});await writeFile(resolve(directory,'Renegade-HQ.user.js'),script);
}
