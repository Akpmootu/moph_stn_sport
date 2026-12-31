const assert=require('node:assert/strict');
// Reads a stored (uncompressed) archive through its central directory, as Excel does.
function unzip(bytes){
  const b=Buffer.from(bytes),end=b.lastIndexOf(Buffer.from('PK\x05\x06')),files={};
  let at=b.readUInt32LE(end+16);
  for(let i=0;i<b.readUInt16LE(end+10);i++){
    assert.equal(b.toString('latin1',at,at+4),'PK\x01\x02');
    const [crc,size,nameLength,local]=[b.readUInt32LE(at+16),b.readUInt32LE(at+24),b.readUInt16LE(at+28),b.readUInt32LE(at+42)];
    const name=b.toString('utf8',at+46,at+46+nameLength),from=local+30+b.readUInt16LE(local+26)+b.readUInt16LE(local+28);
    assert.equal(b.toString('latin1',local,local+4),'PK\x03\x04');assert.equal(b.readUInt32LE(local+14),crc);
    files[name]={crc,data:b.subarray(from,from+size)};at+=46+nameLength+b.readUInt16LE(at+30)+b.readUInt16LE(at+32);
  }
  return files;
}
const cells=xml=>[...xml.matchAll(/<row r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)].map(([,r,row])=>[...row.matchAll(/<c r="[A-Z]+\d+"[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)].map(c=>(c[1]||'').replace(/<[^>]+>/g,'')));
module.exports={unzip,cells};
