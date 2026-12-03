(() => {
 const $=s=>document.querySelector(s), list=$('#event-list'); if(!list)return;
 const items=[...list.querySelectorAll('.event-row')], grid=$('#month-grid'), monthPanel=$('#month-calendar'), title=$('#period-label'), dayTitle=$('#selected-day-label');
 const now=new Date(), today=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 const ukToday=new Date(today+"T12:00:00");
 let cursor=new Date(ukToday.getFullYear(),ukToday.getMonth(),1), selected='', mode='month';
 const key=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
 const dateKey=item=>item.dataset.day;
 const controls=['#event-search','#event-category','#event-area','#event-cost','#from-date','#until-date'].map($);
 const [search,category,area,cost,from,until]=controls;
 function matches(item){const d=dateKey(item);return (!search.value||item.dataset.search.includes(search.value.toLowerCase()))&&(category.value==='All categories'||item.dataset.category===category.value)&&(area.value==='All locations'||item.dataset.area===area.value)&&(cost.value==='All costs'||(cost.value==='Free')===(item.dataset.free==='true'))&&(!from.value||d>=from.value)&&(!until.value||d<=until.value);}
 function render(){
  const matched=items.filter(matches), monthName=new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric'}).format(cursor);
  title.textContent=mode==='list'?'All events':mode==='week'?'Week of '+new Intl.DateTimeFormat('en-GB',{dateStyle:'medium'}).format(new Date(cursor.getFullYear(),cursor.getMonth(),cursor.getDate()-((cursor.getDay()+6)%7))):monthName;
  monthPanel.hidden=mode!=='month';
  $('.period-buttons').hidden=mode==='list';dayTitle.hidden=mode!=='month';list.dataset.view='list';grid.replaceChildren();
  const year=cursor.getFullYear(),month=cursor.getMonth(),prefix=key(cursor).slice(0,7),monthItems=matched.filter(x=>dateKey(x).startsWith(prefix));
  if(mode==='month'){
   if(!selected.startsWith(prefix))selected=monthItems.length?dateKey(monthItems[0]):key(cursor);
   const first=new Date(year,month,1),offset=(first.getDay()+6)%7,days=new Date(year,month+1,0).getDate(),cells=Math.ceil((offset+days)/7)*7;
   for(let i=0;i<cells;i++){
    const date=new Date(year,month,1-offset+i),iso=key(date),dayEvents=matched.filter(x=>dateKey(x)===iso),button=document.createElement('button');
    button.type='button';button.className='calendar-day'+(date.getMonth()!==month?' outside-month':'')+(iso===today?' is-today':'')+(iso===selected?' is-selected':'');button.setAttribute('aria-pressed',String(iso===selected));
    button.tabIndex=iso===selected?0:-1;
    if(iso===today)button.setAttribute('aria-current','date');
    button.setAttribute('aria-label',new Intl.DateTimeFormat('en-GB',{dateStyle:'full'}).format(date)+`, ${dayEvents.length} events`);
    const number=document.createElement('span');number.className='day-number';number.textContent=String(date.getDate());button.append(number);
    dayEvents.forEach(item=>{const event=document.createElement('span');event.className='calendar-event';const time=item.dataset.time;event.textContent=`${time} ${item.querySelector('.event-card-title').textContent}`;button.append(event)});
    button.onclick=()=>{if(date.getMonth()!==month)cursor=new Date(date.getFullYear(),date.getMonth(),1);selected=iso;render();grid.querySelector('.is-selected')?.focus()};
    button.onkeydown=e=>{const jumps={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7};if(jumps[e.key]){e.preventDefault();const target=new Date(date);target.setDate(target.getDate()+jumps[e.key]);selected=key(target);cursor=new Date(target.getFullYear(),target.getMonth(),1);render();[...grid.children].find(b=>b.classList.contains('is-selected'))?.focus()}};
    grid.append(button);
   }
   dayTitle.textContent='Events for '+new Intl.DateTimeFormat('en-GB',{dateStyle:'full'}).format(new Date(selected+'T12:00:00'));
  }
  let visible=0;const weekStart=new Date(cursor);weekStart.setDate(weekStart.getDate()-((weekStart.getDay()+6)%7));const weekEnd=new Date(weekStart);weekEnd.setDate(weekEnd.getDate()+7);
  items.forEach(item=>{const date=dateKey(item),valid=matches(item),show=valid&&(mode==='list'||(mode==='month'?date===selected:date>=key(weekStart)&&date<key(weekEnd)));item.hidden=!show;if(show)visible++;item.querySelector('.past-label').textContent=dateKey(item)<today||(dateKey(item)===today&&item.dataset.time<new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit',hour12:false}).format(now))?'Past event':'Event'});
  $('#event-count').textContent=(mode==='month'?monthItems.length:visible)+' events'+(mode==='month'?' this month':'');
  $('#day-status').textContent=mode==='month'?(visible===1?'1 matching event':visible+' matching events')+' on the selected date.':'';
  $('#day-empty').hidden=visible>0;$('#day-empty').textContent=mode==='month'?'No events on this date. Choose another day or adjust your filters.':'No events match this view. Adjust your filters or browse another period.';
 }
 controls.forEach(c=>c.addEventListener('input',render));
 document.querySelectorAll('button[data-view]').forEach(button=>button.onclick=()=>{const previousMode=mode;mode=button.dataset.view;if(mode==='week'&&previousMode!=='week')cursor=new Date((selected||today)+'T12:00:00');if(mode==='month')cursor=new Date(cursor.getFullYear(),cursor.getMonth(),1);document.querySelectorAll('button[data-view]').forEach(b=>{b.classList.toggle('active',b===button);b.setAttribute('aria-pressed',String(b===button))});render()});
 $('#previous-period').onclick=()=>{cursor=mode==='week'?new Date(cursor.getFullYear(),cursor.getMonth(),cursor.getDate()-7):new Date(cursor.getFullYear(),cursor.getMonth()-1,1);selected='';render()};
 $('#next-period').onclick=()=>{cursor=mode==='week'?new Date(cursor.getFullYear(),cursor.getMonth(),cursor.getDate()+7):new Date(cursor.getFullYear(),cursor.getMonth()+1,1);selected='';render()};
 $('#today-period').onclick=()=>{cursor=new Date(ukToday.getFullYear(),ukToday.getMonth(),mode==='week'?ukToday.getDate():1);selected=today;render()};render();
})();
