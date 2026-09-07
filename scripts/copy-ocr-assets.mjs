import { mkdir,copyFile,readdir,cp } from 'node:fs/promises';
const root='public/vendor/ocr';await mkdir(root,{recursive:true});
await copyFile('node_modules/tesseract.js/dist/worker.min.js',root+'/worker.min.js');
for(const name of await readdir('node_modules/tesseract.js-core'))if(name.endsWith('.wasm')||name.endsWith('.wasm.js'))await copyFile('node_modules/tesseract.js-core/'+name,root+'/'+name);
await copyFile('node_modules/@tesseract.js-data/eng/4.0.0/eng.traineddata.gz',root+'/eng.traineddata.gz');
await copyFile('node_modules/pdfjs-dist/build/pdf.worker.min.mjs',root+'/pdf.worker.min.mjs');
await cp('node_modules/pdfjs-dist/standard_fonts',root+'/standard_fonts',{recursive:true});
for(const [folder,name] of [['tesseract.js','TESSERACT-LICENSE'],['tesseract.js-core','CORE-LICENSE'],['pdfjs-dist','PDFJS-LICENSE']]){try{await copyFile('node_modules/'+folder+'/LICENSE',root+'/'+name);}catch{}}
