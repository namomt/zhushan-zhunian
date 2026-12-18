(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const catalog = Array.isArray(window.READER_CATALOG) ? window.READER_CATALOG : window.READER_CATALOG?.items;
  const KEY = 'zhushan-reader-v1';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { /* Local storage can be unavailable in private/file mode. */ }
  const state = {size:24,theme:'system',positions:{},...saved};
  if (!state.positions || typeof state.positions !== 'object') state.positions = {};
  reconcilePositions();
  state.size = clamp(state.size);
  if (!['system','light','dark'].includes(state.theme)) state.theme = 'system';
  let current = null, generation = 0, retryId = null, scrollTimer = null, restoring = false;
  let blockElements = [], lastPosition = {block:-1,ratio:0};
  let currentData=null,segments=[],segmentIndex=0,segmented=false;
  let blockRoles=[];
  let zoomAnchor=null;
  let pinchController=null;
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  const cache = new Map(), pending = new Map();
  const headerHeight = () => document.querySelector('.app-bar').getBoundingClientRect().height;

  function clamp(value) { const n = Number(value); return Number.isFinite(n) ? Math.min(200,Math.max(8,Math.round(n))) : 24; }
  function persist() { try { localStorage.setItem(KEY,JSON.stringify(state)); } catch (_) { /* Reading still works without persistence. */ } }
  function reconcilePositions() {
    if (!state.positionRevisions || typeof state.positionRevisions !== 'object' || Array.isArray(state.positionRevisions)) state.positionRevisions={};
    for (const item of catalog || []) {
      if (item.readingRevision && state.positionRevisions[item.id]!==item.readingRevision) {
        delete state.positions[item.id];
        state.positionRevisions[item.id]=item.readingRevision;
      }
    }
  }
  function message(text) { $('message').textContent = text; }
  function isDarkTheme() {
    return state.theme === 'dark' || (state.theme === 'system' && systemTheme.matches);
  }
  function updateThemeButton() {
    const label = isDarkTheme() ? '切換為日間模式' : '切換為夜間模式';
    $('theme-icon').textContent = isDarkTheme() ? '☀︎' : '☾';
    $('toggle-theme').setAttribute('aria-label', label);
    $('toggle-theme').title = label;
  }
  function applyTheme(value) {
    state.theme = value;
    if (value === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = value;
    updateThemeButton();
    persist();
  }
  function capturePosition(viewportY=null) {
    if (!current || !blockElements.length) return {block:-1,ratio:0};
    if(scrollY<12)return segmentIndex>0?{block:segments[segmentIndex].start,ratio:0,atTop:true}:{block:-1,ratio:0};
    const target = viewportY===null ? headerHeight()+22 : Math.max(headerHeight()+22,Math.min(innerHeight-24,viewportY));
    let lo=0, hi=blockElements.length-1, index=0;
    // scrollTo rounds to device pixels; a fractional glyph baseline must not
    // move an exact boundary anchor back into the preceding large-text page.
    while (lo<=hi) { const mid=(lo+hi)>>1; if (blockElements[mid].getBoundingClientRect().top<=target+2) {index=mid;lo=mid+1;} else hi=mid-1; }
    const rect=blockElements[index].getBoundingClientRect();
    return {block:Number(blockElements[index].dataset.block),ratio:Math.max(0,Math.min(1,(target-rect.top)/Math.max(rect.height,1))),...(viewportY===null?{}:{viewportY:target})};
  }
  function restorePosition(position) {
    restoring=true;
    const node=position?$('b-'+position.block):null;
    if (!position || position.block<0 || !node || position.atTop) scrollTo(0,0);
    else { const rect=node.getBoundingClientRect(); const bar=Number.isFinite(position.viewportY)?Math.max(headerHeight()+22,Math.min(innerHeight-24,position.viewportY)):headerHeight()+22; scrollTo(0,scrollY+rect.top+rect.height*Math.max(0,Math.min(1,position.ratio||0))-bar); }
    requestAnimationFrame(()=>{ restoring=false; updateProgress(); });
  }
  function savePosition() { if (!current || restoring) return; lastPosition=capturePosition(); state.positions[current.id]=lastPosition; state.lastId=current.id; persist(); }
  function changeSize(value,keepPosition=true,options={}) {
    const anchor=keepPosition?(options.anchor||zoomAnchor||capturePosition()):null;
    state.size=clamp(value); document.documentElement.style.setProperty('--reader-size',state.size+'px');
    document.documentElement.classList.toggle('large-text',state.size>=96);
    $('font-size').value=state.size+'px'; $('font-slider').value=state.size;
    $('font-slider').setAttribute('aria-valuetext',state.size+' 像素');
    if(options.persist!==false)persist();
    // Keep the touched DOM nodes alive until both-finger resizing has ended.
    if(!options.deferPages && currentData && requiresPages()!==segmented)renderBody(anchor||{block:-1,ratio:0});
    if (anchor) { if(options.immediate)restorePosition(anchor);else requestAnimationFrame(()=>restorePosition(anchor)); }
  }
  function updateDownload(item=null) {
    const link=$('download-pdf');
    link.hidden=true;link.textContent='下載 PDF';link.removeAttribute('href');link.removeAttribute('download');link.removeAttribute('aria-label');
    const pdf=item?.pdf;
    if(!pdf || pdf.file!==`pdf/${item.id}.pdf`)return;
    if(item.isReference && !['reference-original','reference-word-export'].includes(pdf.kind))return;
    const original=item.isReference && pdf.kind==='reference-original';
    link.href=pdf.file+(pdf.sha256?'?v='+encodeURIComponent(pdf.sha256):'');link.download=pdf.filename;
    link.textContent=item.id==='39' && pdf.pages===82?'原版 PDF（82 頁）':original?'原始 PDF':'下載 PDF';
    link.setAttribute('aria-label',`下載〈${item.title}〉${link.textContent.replace(/^下載 /,'')}`);link.hidden=false;
  }
  function updateProgress() {
    const rect=$('reading').getBoundingClientRect();
    const total=Math.max(1,rect.height-innerHeight+90);
    const within=Math.max(0,Math.min(1,(-rect.top+90)/total));
    const value=Math.round(((segmentIndex+within)/Math.max(1,segments.length))*1000)/10;
    $('reading-progress').value=value;
    $('reading-progress').setAttribute('aria-valuetext',`已閱讀 ${value}%`);
  }
  window.ReaderData = {
    register(id,data) { id=String(id); if (!catalog?.some(x=>String(x.id)===id)) return; cache.set(id,data); const entry=pending.get(id); if(entry){ clearTimeout(entry.timer); pending.delete(id); entry.resolve(data); } }
  };
  function loadData(item) {
    const id=String(item.id);
    if (cache.has(id)) return Promise.resolve(cache.get(id));
    if (pending.has(id)) return pending.get(id).promise;
    let resolve,reject;
    const promise=new Promise((a,b)=>{resolve=a;reject=b;});
    const script=document.createElement('script');
    const fail=()=>{const entry=pending.get(id);if(!entry)return;clearTimeout(entry.timer);pending.delete(id);script.remove();reject(new Error('讀取失敗'));};
    const timer=setTimeout(fail,15000);
    pending.set(id,{promise,resolve,reject,timer});
    script.src=(item.file || `data/${id}.js`)+(item.data_sha256?'?v='+encodeURIComponent(item.data_sha256):'');
    script.async=true;script.onerror=fail;script.onload=()=>{if(!cache.has(id))fail();};
    document.head.append(script);
    return promise;
  }
  function addRuns(target,runs) {
    let lineStart=true;
    for (const raw of runs||[]) {
      const run=typeof raw==='string'?{text:raw}:raw;
      if (run.image) { const img=document.createElement('img');img.src=run.image.src;img.alt=run.image.alt||'';img.loading='lazy';target.append(img);continue; }
      const visible=(run.text||'').split(/(\n)/).map(part=>{if(part==='\n'){lineStart=true;return part;}if(lineStart)part=part.replace(/^[ \t\u3000\u00a0]+/,'');if(part)lineStart=false;return part;}).join('');
      let element=document.createDocumentFragment();
      for(const piece of visible.split(/(—)/)) {
        element.append(document.createTextNode(piece));
        if(piece==='—'){const br=document.createElement('wbr');br.className='breakable-mark';element.append(br);}
      }
      const wrap=(tag,className)=>{const el=document.createElement(tag);if(className)el.className=className;el.append(element);element=el;};
      if(run.bpmf)wrap('span','case-bpmf');
      if(run.italic)wrap('em');
      if(run.bold)wrap('strong');
      if(run.quote)wrap('span','scripture');
      if(run.superscript)wrap('sup');
      if(run.subscript)wrap('sub');
      if(run.href && /^(https?:\/\/|mailto:|#)/i.test(run.href)) {const a=document.createElement('a');a.href=run.href;if(!run.href.startsWith('#')){a.target='_blank';a.rel='noopener noreferrer';}a.append(element);element=a;}
      if(Number.isInteger(run.jump)){
        const a=document.createElement('a');
        a.href='#b-'+run.jump;
        a.className='story-link';
        a.addEventListener('click',e=>{
          e.preventDefault();
          const id='b-'+run.jump;
          if(!$(id))renderBody({block:run.jump,ratio:0});
          const target=$(id);
          if(target){target.tabIndex=-1;target.focus({preventScroll:true});target.scrollIntoView({block:'start'});savePosition();}
        });
        a.append(element);element=a;
      }
      target.append(element);
    }
  }
  function renderBlock(block) {
    let node;
    if(block.type==='table') {
      node=document.createElement('div');node.className='table-wrap';node.tabIndex=0;node.setAttribute('role','region');node.setAttribute('aria-label',block.caption||'表格，可橫向捲動');
      const table=document.createElement('table');const body=document.createElement('tbody');
      for(const row of block.rows||[]) {const tr=document.createElement('tr');for(const cell of row.cells||row) {const td=document.createElement(cell.header?'th':'td');if(cell.colspan)td.colSpan=cell.colspan;if(cell.rowspan)td.rowSpan=cell.rowspan;if(cell.blocks)for(const inner of cell.blocks)td.append(renderBlock(inner));else addRuns(td,cell.runs||[{text:typeof cell==='string'?cell:cell.text||''}]);tr.append(td);}body.append(tr);}
      table.append(body);node.append(table);
    } else if(block.type==='image') {
      node=document.createElement('figure');const img=document.createElement('img');img.src=block.src;img.alt=block.alt||'';img.loading='lazy';if(block.width)img.width=block.width;if(block.height)img.height=block.height;node.append(img);if(block.caption){const caption=document.createElement('figcaption');caption.textContent=block.caption;node.append(caption);}
    } else {
      const tag=block.type==='heading'?`h${Math.min(6,Math.max(2,Number(block.level||1)+1))}`:block.type==='quote'?'blockquote':'p';
      node=document.createElement(tag);
      if(block.note)node.classList.add('case-note');
      if(block.continuation)node.classList.add('case-continuation');
      if(block.type==='list')node.classList.add('list-paragraph');
      if(block.style==='Source')node.classList.add('source-paragraph');
      if(block.prefix)node.append(document.createTextNode(block.prefix));
      if(block.note && block.text.includes('\n')){
        let chunk=document.createElement('span');
        chunk.className='verse-unit';
        const flush=()=>{if(chunk.childNodes.length)node.append(chunk);chunk=document.createElement('span');chunk.className='verse-unit';};
        for(const run of block.runs){
          for(const s of run.text.split(/([\u3000 \n]+)/)){
            if(!s)continue;
            if(/^[\u3000 \n]/.test(s)){flush();node.append(document.createTextNode(s));}
            else addRuns(chunk,[{...run,text:s}]);
          }
        }
        flush();
      }else addRuns(node,block.runs||[{text:block.text||''}]);
      if(block.blocks)for(const inner of block.blocks)node.append(renderBlock(inner));
    }
    if(block.objects?.some(object=>object.type==='pict' && object.children?.includes('rect'))) {
      const wrapper=document.createElement('div');wrapper.append(node,document.createElement('hr'));node=wrapper;
    }
    return node;
  }
  function blockLength(block) {
    if(block.type==='table')return (block.rows||[]).reduce((n,row)=>n+(row.cells||row).reduce((m,c)=>m+(c.blocks||[]).reduce((k,b)=>k+blockLength(b),0),0),0);
    return (block.runs||[{text:block.text||''}]).reduce((n,r)=>n+(typeof r==='string'?r:r.text||'').length,0);
  }
  function readingRoles(data) {
    const roles=[];
    if(String(data.id)!=='39')return roles;
    let question=null,inCase=false;
    data.blocks.forEach((block,i)=>{
      const text=(block.runs||[{text:block.text||''}]).map(r=>typeof r==='string'?r:r.text||'').join('');
      const match=block.type==='heading' && text.match(/^\s*(\d+)\s*[、.．]?\s*問/);
      if(match){question=Number(match[1]);inCase=false;roles[i]={kind:'question-heading',question};}
      else if(block.type==='heading' && Number(block.level)===5 && question){inCase=true;roles[i]={kind:'case-heading',question};}
      else if(block.type==='heading' && Number(block.level)<=3){question=null;inCase=false;}
      else if(inCase && block.story)roles[i]={kind:'case-body',question};
    });
    roles.forEach((role,i)=>{if(role.kind.startsWith('case-'))role.end=roles[i+1]?.kind!=='case-body';});
    return roles;
  }
  function decorateReadingBlock(node,role) {
    if(!role)return;
    node.classList.add(role.kind);
    if(role.kind.startsWith('case-')) {
      node.classList.add('case-block');
      if(role.end)node.classList.add('case-end');
      if(role.kind==='case-heading') {
        const label=document.createElement('span');label.className='case-context';
        label.textContent=`補充案例 · 第 ${role.question} 問`;
        node.prepend(label);
      }
    }
  }
  function requiresPages(){return !!currentData && state.size>=96 && currentData.blocks.reduce((n,b)=>n+blockLength(b),0)>18000;}
  function renderBody(anchor={block:-1,ratio:0},requestedPart=null) {
    segmented=requiresPages();segments=[];
    if(segmented){let start=0,count=0;currentData.blocks.forEach((block,i)=>{const len=blockLength(block);if(count+len>18000 && i>start){let end=i;while(end>start&&currentData.blocks[end-1].type==='heading')end--;if(end>start){segments.push({start,end});start=end;count=currentData.blocks.slice(end,i).reduce((n,b)=>n+blockLength(b),0);}}count+=len;});segments.push({start,end:currentData.blocks.length});}
    else segments=[{start:0,end:currentData.blocks.length}];
    segmentIndex=requestedPart===null?Math.max(0,segments.findIndex(x=>anchor.block>=x.start&&anchor.block<x.end)):Math.max(0,Math.min(segments.length-1,requestedPart));
    const range=segments[segmentIndex],fragment=document.createDocumentFragment();
    currentData.blocks.slice(range.start,range.end).forEach((block,offset)=>{const i=range.start+offset,el=renderBlock(block);el.id=`b-${i}`;el.dataset.block=String(i);decorateReadingBlock(el,blockRoles[i]);fragment.append(el);});
    $('article-body').replaceChildren(fragment);blockElements=[...$('article-body').children];
    $('article-body').dataset.segment=String(segmentIndex);$('article-body').dataset.segments=String(segments.length);
    document.querySelectorAll('.page-controls').forEach(el=>el.hidden=segments.length<2);
    document.querySelectorAll('[data-part-prev]').forEach(el=>el.disabled=segmentIndex===0);
    document.querySelectorAll('[data-part-next]').forEach(el=>el.disabled=segmentIndex===segments.length-1);
    document.querySelectorAll('[data-part-indicator]').forEach(el=>el.textContent=`大字分頁 ${segmentIndex+1} / ${segments.length}`);
    renderOutline();
  }
  function turnPart(delta) {
    const target=segmentIndex+delta;if(target<0||target>=segments.length)return;
    const anchor={block:segments[target].start,ratio:0,atTop:true};state.positions[current.id]=anchor;persist();
    renderBody(anchor,target);$('reading').focus({preventScroll:true});requestAnimationFrame(()=>restorePosition(anchor));
  }
  function renderOutline() {
    const nav=$('outline-list');nav.replaceChildren();
    const headings=currentData.blocks.map((block,i)=>({block,i})).filter(x=>x.block.type==='heading');
    $('open-outline').disabled=!headings.length;
    $('open-outline').title=headings.length?'跳到本篇的小節':'本篇沒有分節標題';
    for(const {block,i} of headings) {const a=document.createElement('a');a.href=`#${current.id}:b-${i}`;a.textContent=(block.runs||[{text:block.text||''}]).map(r=>r.text||'').join('');a.dataset.level=String(Number(block.level||1)+1);const role=blockRoles[i];if(role?.kind==='case-heading'){a.classList.add('outline-case');const label=document.createElement('span');label.className='case-context';label.textContent=`補充案例 · 第 ${role.question} 問`;a.prepend(label);}else if(role?.kind==='question-heading')a.classList.add('outline-question');a.addEventListener('click',e=>{e.preventDefault();$('outline').close();if(!$('b-'+i))renderBody({block:i,ratio:0});requestAnimationFrame(()=>{const node=$('b-'+i);node.scrollIntoView({block:'start',behavior:'auto'});node.tabIndex=-1;node.focus({preventScroll:true});savePosition();});});nav.append(a);}
  }
  function renderList() {
    const query=$('search').value.trim().normalize('NFKC').toLocaleLowerCase();const cat=$('category').value;
    const list=catalog.filter(x=>(!cat||x.category===cat)&&(!query||`${x.title} ${x.byline||''} ${x.category} ${x.id}`.normalize('NFKC').toLocaleLowerCase().includes(query)));
    const nav=$('document-list');nav.replaceChildren();let groupName=null,group=null;
    for(const item of list) {if(item.category!==groupName){groupName=item.category;group=document.createElement('section');group.className='list-group';const h=document.createElement('h3');h.textContent=groupName;group.append(h);nav.append(group);}const link=document.createElement('a');link.className='doc-link';link.href=`#${item.id}`;link.dataset.id=item.id;if(current?.id===item.id)link.setAttribute('aria-current','page');const number=document.createElement('span');number.className='doc-number';number.textContent=item.id;const title=document.createElement('span');title.className='doc-title';title.textContent=item.title;link.append(number,title);if(item.byline){const by=document.createElement('small');by.textContent=item.byline;link.append(by);}link.addEventListener('click',e=>{e.preventDefault();$('library').close();selectItem(item.id,true,true);});group.append(link);}
    $('result-count').textContent=`共 ${list.length} 份`;$('empty-results').hidden=!!list.length;$('clear-search').hidden=!$('search').value;
  }
  async function selectItem(id,changeHash=false,focus=false,restoreSaved=true) {
    id=String(id);const item=catalog.find(x=>String(x.id)===id);
    if(!item){message('這個篇目不存在，請從選篇清單重新選擇。');return;}
    pinchController?.cancel();savePosition();const token=++generation;retryId=id;
    updateDownload();
    $('reading').setAttribute('aria-busy','true');$('load-error').hidden=true;message(`正在讀取〈${item.title}〉…`);
    try {
      const data=await loadData(item);if(token!==generation)return;
      if(!Array.isArray(data.blocks))throw new Error('資料格式不完整');
      current={...item,id};
      currentData=data;
      blockRoles=readingRoles(data);
      $('article-title').textContent=data.title||item.title;$('article-byline').textContent=data.byline||item.byline||'';
      $('current-short').textContent=item.title;$('current-short').title=item.title;$('current-category').textContent=item.category;
      $('open-library').setAttribute('aria-label', `選擇文章，目前為${item.title}`);
      document.title=`${item.title}｜竹山助念課程`;
      const anchor=(restoreSaved && state.positions[id])||{block:-1,ratio:0};
      renderBody(anchor);renderList();updateDownload(item);
      const index=catalog.indexOf(item);$('previous').disabled=index===0;$('next').disabled=index===catalog.length-1;
      $('reading').setAttribute('aria-busy','false');message('');state.lastId=id;persist();
      if(changeHash && location.hash!==`#${id}`)history.pushState({id},'',`#${id}`);
      if(!location.hash)history.replaceState({id},'',`#${id}`);
      if(focus)$('reading').focus({preventScroll:true});
      requestAnimationFrame(()=>{restorePosition(anchor);lastPosition=anchor;});
      // After the bundled font swaps in, retain the same paragraph position.
      document.fonts?.ready.then(()=>{if(token===generation && current?.id===id)restorePosition((restoreSaved && state.positions[id])||anchor);});
    } catch(error) {
      if(token!==generation)return;
      $('reading').setAttribute('aria-busy','false');message('');$('load-error').hidden=false;
      $('error-text').textContent=`無法讀取〈${item.title}〉。請確認 index.html、assets 與 data 資料夾一起保留，再重新讀取。`;
    }
  }
  function closeOnOutside(dialog) {dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();});}
  function closeZoom() {if($('zoom').matches(':popover-open'))$('zoom').hidePopover();}
  function positionZoom() {
    const width=Math.min(340,innerWidth-24),button=$('open-zoom').getBoundingClientRect();
    $('zoom').style.left=Math.max(12,Math.min(innerWidth-width-12,button.right-width))+'px';
    $('zoom').style.top=(headerHeight()+8)+'px';
  }
  changeSize(state.size,false);applyTheme(state.theme);
  if(!Array.isArray(catalog)||!catalog.length){$('article-title').textContent='無法讀取篇目清單';$('reading').setAttribute('aria-busy','false');message('請保留 data 與 assets 資料夾，並從完整資料夾中的 index.html 開啟。');return;}
  for(const item of catalog)item.id=String(item.id);
  pinchController=window.ReaderPinch?.install({
    surface:$('reading'),
    canStart:()=>!!current && $('reading').getAttribute('aria-busy')==='false' && !document.querySelector('dialog[open]') && !$('zoom').matches(':popover-open'),
    getSize:()=>state.size,
    capture:capturePosition,
    apply:(size,anchor)=>changeSize(size,true,{anchor,persist:false,immediate:true,deferPages:true}),
    finish:anchor=>{changeSize(state.size,true,{anchor,immediate:true});requestAnimationFrame(savePosition);}
  });
  addEventListener('resize',()=>pinchController?.cancel());
  addEventListener('pagehide',()=>pinchController?.cancel());
  for(const category of new Set(catalog.map(x=>x.category))){const option=document.createElement('option');option.value=category;option.textContent=category;$('category').append(option);}
  $('search').addEventListener('input',renderList);$('category').addEventListener('change',renderList);
  $('clear-search').addEventListener('click',()=>{$('search').value='';$('search').focus();renderList();});
  $('open-library').addEventListener('click',()=>{closeZoom();if(!$('library').open)$('library').showModal();$('open-library').setAttribute('aria-expanded','true');});
  $('close-library').addEventListener('click',()=>$('library').close());
  $('library').addEventListener('close',()=>{$('open-library').setAttribute('aria-expanded','false');});
  $('zoom').addEventListener('beforetoggle',e=>{if(e.newState==='open'){zoomAnchor=capturePosition();positionZoom();}});
  $('zoom').addEventListener('toggle',e=>{const open=e.newState==='open';$('open-zoom').setAttribute('aria-expanded',String(open));if(!open)zoomAnchor=null;});
  for(const event of ['pointerdown','keydown'])$('font-slider').addEventListener(event,()=>{zoomAnchor=capturePosition();});
  addEventListener('resize',()=>{if($('zoom').matches(':popover-open'))positionZoom();});
  $('toggle-theme').addEventListener('click', () => {
    closeZoom();
    applyTheme(isDarkTheme() ? 'light' : 'dark');
  });
  systemTheme.addEventListener('change', updateThemeButton);
  const bar = document.querySelector('.app-bar');
  const barObserver = new ResizeObserver(() => {
    document.documentElement.style.setProperty('--bar-height', `${bar.getBoundingClientRect().height}px`);
    if ($('zoom').matches(':popover-open')) positionZoom();
  });
  barObserver.observe(bar);
  $('open-outline').addEventListener('click',()=>{closeZoom();$('outline').showModal();});
  document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
  for(const id of ['library','outline'])closeOnOutside($(id));
  $('font-slider').addEventListener('input',e=>changeSize(e.target.value));
  $('retry').addEventListener('click',()=>selectItem(retryId,true,true));
  document.querySelectorAll('[data-part-prev]').forEach(el=>el.addEventListener('click',()=>turnPart(-1)));
  document.querySelectorAll('[data-part-next]').forEach(el=>el.addEventListener('click',()=>turnPart(1)));
  $('back-top').addEventListener('click',()=>{if(segmentIndex)renderBody({block:-1,ratio:0},0);scrollTo(0,0);$('article-title').tabIndex=-1;$('article-title').focus({preventScroll:true});savePosition();});
  for(const [id,delta] of [['previous',-1],['next',1]])$(id).addEventListener('click',()=>{if(current){const index=catalog.findIndex(x=>String(x.id)===current.id);if(catalog[index+delta])selectItem(catalog[index+delta].id,true,true);}});
  addEventListener('hashchange',()=>{const id=location.hash.slice(1).split(':')[0];if(id!==current?.id)selectItem(id||catalog[0].id,false,true);});
  addEventListener('popstate',()=>{const id=location.hash.slice(1).split(':')[0];if(id!==current?.id)selectItem(id||catalog[0].id,false,true);});
  addEventListener('scroll',()=>{updateProgress();clearTimeout(scrollTimer);scrollTimer=setTimeout(savePosition,220);},{passive:true});
  addEventListener('pagehide',savePosition);
  renderList();
  const requested=location.hash.slice(1).split(':')[0];
  const initial=catalog.some(x=>x.id===requested)?requested:catalog[0].id;
  if(requested && requested!==initial)history.replaceState({id:initial},'',`#${initial}`);
  selectItem(initial,false,false,requested===initial);
})();
