'use client';
// OCR and PDF rendering run only on the operator's device. Runtime assets are
// shipped with the app, not fetched from a third-party OCR service.
export async function recognizeInvoice(file:File,progress:(message:string)=>void):Promise<string>{
 const {createWorker}=await import('tesseract.js');let worker:Awaited<ReturnType<typeof createWorker>>|null=null;
 const recognize=async(image:File|HTMLCanvasElement)=>{if(!worker)worker=await createWorker('eng',1,{workerPath:'/vendor/ocr/worker.min.js',langPath:'/vendor/ocr',corePath:'/vendor/ocr',workerBlobURL:false,logger:m=>{if(m.status==='recognizing text')progress(`Reading text · ${Math.round(m.progress*100)}%`);}});return (await worker.recognize(image)).data.text;};
 try{if(file.type!=='application/pdf')return await recognize(file);
 const pdfjs=await import('pdfjs-dist');pdfjs.GlobalWorkerOptions.workerSrc='/vendor/ocr/pdf.worker.min.mjs';const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),standardFontDataUrl:'/vendor/ocr/standard_fonts/'});const pdf=await task.promise;
 try{if(pdf.numPages>10)throw new Error('Automatic reading supports up to ten PDF pages. Split this invoice, or enter its details manually.');let text='';for(let i=1;i<=pdf.numPages;i++){progress(`Reading page ${i} of ${pdf.numPages}`);const page=await pdf.getPage(i),content=await page.getTextContent();let pageText='';for(const item of content.items){if('str'in item)pageText+=item.str+(item.hasEOL?'\n':' ');}if(pageText.trim().length<30){const initial=page.getViewport({scale:1}),scale=Math.min(2,2200/Math.max(initial.width,initial.height)),viewport=page.getViewport({scale}),canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);await page.render({canvas,viewport}).promise;pageText=await recognize(canvas);canvas.width=canvas.height=0;}text+=pageText+'\n';page.cleanup();}return text;}finally{await task.destroy();}
 }finally{if(worker)await (worker as Awaited<ReturnType<typeof createWorker>>).terminate();}
}
