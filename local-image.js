/* 用实际文件签名识别位图，后续只保存浏览器能成功解码的本地图片。 */
(() => {
  'use strict';
  const maxSize=5*1024*1024;

  function kind(bytes) {
    const startsWith=prefix=>prefix.every((byte,i)=>bytes[i]===byte);
    if(startsWith([137,80,78,71,13,10,26,10]))return 'image/png';
    if(startsWith([255,216,255]))return 'image/jpeg';
    if(startsWith([82,73,70,70])&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')return 'image/webp';
    throw Error('请选择 PNG、JPEG 或 WebP 图片。');
  }

  async function read(file) {
    if(file.size>maxSize)throw Error('单张图片最多 5 MiB。');
    const mime=kind(new Uint8Array(await file.slice(0,12).arrayBuffer()));
    const blob=file.slice(0,file.size,mime);
    const url=URL.createObjectURL(blob);
    let pixelWidth,pixelHeight;
    try {
      const image=new Image();
      image.src=url;
      try { await image.decode(); }
      catch { throw Error('图片无法解码，请检查文件是否完整。'); }
      pixelWidth=image.naturalWidth;pixelHeight=image.naturalHeight;
      if(!pixelWidth||!pixelHeight||pixelWidth*pixelHeight>48000000)throw Error('图片像素总量最多 4,800 万。');
    } finally { URL.revokeObjectURL(url); }
    const data=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(Error('无法读取图片，请重新选择文件。'));
      reader.readAsDataURL(blob);
    });
    return {data,pixelWidth,pixelHeight};
  }

  window.FigureLocalImage={read};
})();
