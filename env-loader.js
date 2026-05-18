// Simple env loader for local development
// Usage: node env-loader.js
const fs = require('fs');
const path = require('path');
const dotenvPath = path.join(__dirname, '.env');
if(!fs.existsSync(dotenvPath)){
  console.error('.env not found. Copy .env.example -> .env and add your key.');
  process.exit(1);
}
const envText = fs.readFileSync(dotenvPath,'utf8');
const lines = envText.split(/\r?\n/).filter(Boolean);
const obj = {};
lines.forEach(l=>{const idx=l.indexOf('='); if(idx>0){const k=l.slice(0,idx).trim(); const v=l.slice(idx+1).trim(); obj[k]=v;}});
const out = `window.__ENV = ${JSON.stringify(obj, null, 2)};`;
fs.writeFileSync(path.join(__dirname,'env.js'), out);
console.log('Generated env.js');
