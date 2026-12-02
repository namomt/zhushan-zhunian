"""修改 data JSON 後，同步產生本機瀏覽器可以載入的 JS 包。只使用 Python 標準函式庫。"""
from pathlib import Path
import hashlib
import json
import re

ROOT=Path(__file__).resolve().parent
DATA=ROOT/'data'
catalog=json.loads((DATA/'catalog.json').read_text(encoding='utf-8-sig'))
assert isinstance(catalog.get('items'),list) and catalog['items'],'篇目清單不可空白'
seen=set();prepared=[]
for item in catalog['items']:
    ident=str(item['id'])
    assert re.fullmatch(r'[0-9]{2,4}',ident),f'篇目ID必須是2–4位數字：{ident}'
    assert ident not in seen,f'重複篇目ID：{ident}'
    seen.add(ident)
    if item.get('pdf'):
        pdf=item['pdf']
        assert not item.get('isReference') or pdf.get('kind') in ['reference-original','reference-word-export'],f'{ident} 補充參考書須標示PDF來源'
        if pdf.get('kind')=='reference-word-export':
            assert pdf.get('source_sha256')==item.get('source_sha256'),f'{ident} Word匯出PDF與網頁來源版本不符'
        assert pdf.get('file')==f'pdf/{ident}.pdf',f'{ident} PDF路徑與篇號不符'
        pdf_source=ROOT/pdf['file']
        assert pdf_source.is_file(),f'{ident} 缺少PDF檔案'
        assert hashlib.sha256(pdf_source.read_bytes()).hexdigest()==pdf.get('sha256'),f'{ident} PDF雜湊不符，請核對講稿Word匯出版或參考書原始PDF後更新目錄'
    source=DATA/f'{ident}.json'
    doc=json.loads(source.read_text(encoding='utf-8-sig'))
    assert str(doc.get('id'))==ident and isinstance(doc.get('blocks'),list),f'{ident} 資料結構不完整'
    if item.get('pdf',{}).get('kind')=='reference-word-export':
        assert doc.get('metadata',{}).get('source_sha256')==item['pdf']['source_sha256'],f'{ident} 正文來源與PDF不同'
    for key in ['title','byline']:
        item[key]=doc.get(key,item.get(key,''))
    item['file']=f'data/{ident}.js';item['jsonFile']=f'data/{ident}.json'
    item['data_sha256']=hashlib.sha256(source.read_bytes()).hexdigest()
    text=json.dumps(doc,ensure_ascii=False,separators=(',',':'))
    prepared.append((DATA/f'{ident}.js',f'window.ReaderData.register({json.dumps(ident)},{text});\n'))
# Validate every input before writing any output. Do not delete unmatched files.
for path,text in prepared:path.write_text(text,encoding='utf-8')
catalog_text=json.dumps(catalog,ensure_ascii=False,indent=2)
(DATA/'catalog.json').write_text(catalog_text,encoding='utf-8')
(DATA/'catalog.js').write_text('window.READER_CATALOG='+catalog_text+';\n',encoding='utf-8')
print(f'已同步 {len(prepared)} 份資料包。原始JSON正文保留。')
