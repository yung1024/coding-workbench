/* Small dependency-free OOXML exporter; free text stays literal, never a formula. */
(() => {
  'use strict';
  const utf8=s=>new TextEncoder().encode(s);
  const safe=value=>String(value??'').replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF\uD800-\uDFFF]/g,ch=>ch.length===2?ch:'\\u'+ch.charCodeAt(0).toString(16).toUpperCase().padStart(4,'0'));
  const xml=s=>safe(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c])).replace(/\r/g,'&#13;');
  const column=n=>{let x='';for(n++;n;n=Math.floor((n-1)/26))x=String.fromCharCode(65+(n-1)%26)+x;return x;};
  const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
  function crc(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0;}
  function zip(entries){
    const pieces=[],central=[];let offset=0;
    for(const [name,text] of entries){
      const filename=utf8(name),data=utf8(text),sum=crc(data),head=new Uint8Array(30),h=new DataView(head.buffer);
      h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x800,true);h.setUint32(14,sum,true);h.setUint32(18,data.length,true);h.setUint32(22,data.length,true);h.setUint16(26,filename.length,true);pieces.push(head,filename,data);
      const c=new Uint8Array(46),v=new DataView(c.buffer);
      v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint16(8,0x800,true);v.setUint32(16,sum,true);v.setUint32(20,data.length,true);v.setUint32(24,data.length,true);v.setUint16(28,filename.length,true);v.setUint32(42,offset,true);central.push(c,filename);offset+=head.length+filename.length+data.length;
    }
    const size=central.reduce((n,b)=>n+b.length,0),end=new Uint8Array(22),v=new DataView(end.buffer);
    v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,size,true);v.setUint32(16,offset,true);
    return new Blob([...pieces,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }
  window.BC_XLSX=sheets=>{
    const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rels='http://schemas.openxmlformats.org/package/2006/relationships';
    const tag=s=>'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+s;
    const font=(size,bold=false,color='FF222222')=>`<font>${bold?'<b/>':''}<sz val="${size}"/><name val="Arial"/><color rgb="${color}"/></font>`;
    const alignment='<alignment vertical="top" wrapText="1"/>';
    const styles=tag(`<styleSheet xmlns="${ns}"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm:ss"/></numFmts><fonts count="4">${font(11)}${font(11,true)}${font(15,true)}${font(10,false,'FF555555')}</fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFECECEC"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF999999"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1">${alignment}</xf><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyAlignment="1">${alignment}</xf><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyAlignment="1">${alignment}</xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1" applyNumberFormat="1">${alignment}</xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
    const entries=[
      ['[Content_Types].xml',tag(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`)],
      ['_rels/.rels',tag(`<Relationships xmlns="${rels}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`)],
      ['xl/workbook.xml',tag(`<workbook xmlns="${ns}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s,i)=>`<sheet name="${xml(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets><definedNames>${sheets.map((s,i)=>`<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${xml(s.name.replace(/'/g,"''"))}'!$1:$${s.headerRow||1}${s.freezeColumns?`,&#39;${xml(s.name.replace(/'/g,"''"))}&#39;!$A:$${column(s.freezeColumns-1)}`:''}</definedName>`).join('')}</definedNames></workbook>`)],
      ['xl/_rels/workbook.xml.rels',tag(`<Relationships xmlns="${rels}">${sheets.map((s,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="styles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`)],
      ['xl/styles.xml',styles]
    ];
    for(const [i,s] of sheets.entries()){
      const header=s.headerRow||1,cols=s.rows[header-1].length,widths=s.widths||Array(cols).fill(24),freeze=s.freezeColumns||0;
      const rows=s.rows.map((row,n)=>{
        const height=n+1===header?32:n+1<header?(n===1?32:24):Math.min(409,Math.max(34,...row.map((value,c)=>String(value??'').split('\n').reduce((total,line)=>total+Math.max(1,Math.ceil(Array.from(line).reduce((count,ch)=>count+(ch.codePointAt(0)>255?2:1),0)/widths[c])),0)*14+10)));
        const cells=row.map((value,c)=>{
          const cell=column(c)+(n+1),style=n+1===header?1:n+1<header?(n===1?2:3):0;
          if(Object.prototype.toString.call(value)==='[object Date]'){
            if(!Number.isFinite(value.getTime()))throw Error('无效的导出时间');
            return `<c r="${cell}" s="4"><v>${value.getTime()/86400000+25569}</v></c>`;
          }
          const content=safe(value);
          if(content.length>32767)throw Error('Excel单元格文字过长，请使用研究导出分段。');
          return `<c r="${cell}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(content)}</t></is></c>`;
        }).join('');
        return `<row r="${n+1}" ht="${height}" customHeight="1">${cells}</row>`;
      }).join('');
      const merges=s.merges?.length?`<mergeCells count="${s.merges.length}">${s.merges.map(ref=>`<mergeCell ref="${xml(ref)}"/>`).join('')}</mergeCells>`:'';
      entries.push([`xl/worksheets/sheet${i+1}.xml`,tag(`<worksheet xmlns="${ns}"><dimension ref="A1:${column(cols-1)}${s.rows.length}"/><sheetViews><sheetView showGridLines="0" zoomScale="85" workbookViewId="0"><pane ${freeze?`xSplit="${freeze}" `:''}ySplit="${header}" topLeftCell="${column(freeze)}${header+1}" activePane="${freeze?'bottomRight':'bottomLeft'}" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="34"/><cols>${widths.map((width,c)=>`<col min="${c+1}" max="${c+1}" width="${width}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData><autoFilter ref="A${header}:${column(cols-1)}${s.rows.length}"/>${merges}<printOptions horizontalCentered="0"/><pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="8" orientation="landscape" scale="100"/><headerFooter><oddFooter>&amp;C第 &amp;P 页 / 共 &amp;N 页</oddFooter></headerFooter></worksheet>`)]);
    }
    return zip(entries);
  };
})();
