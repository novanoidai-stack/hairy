/* Mecha · reservar una llamada comercial. Fuera del HTML para que la CSP no necesite unsafe-inline.
   Depende de auth.js y phone-e164.js, cargados antes con defer. */
(function(){
  var $=function(s,c){return (c||document).querySelector(s);};
  var $$=function(s,c){return Array.prototype.slice.call((c||document).querySelectorAll(s));};
  if (window.PhoneE164) PhoneE164.mount($('#fPhone'));
  function escHtml(s){if(s==null)return'';return String(s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}

  var DOW=['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
  var DOWS=['DOM','LUN','MAR','MIÉ','JUE','VIE','SÁB'];
  var MON=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  var MONL=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];

  var state={day:null,slot:null,tool:null};

  /* ---- calendar: month grid, Mon-first, Sundays closed, next 45 days bookable ---- */
  var today=new Date(); today.setHours(0,0,0,0);
  var maxDate=new Date(today); maxDate.setDate(today.getDate()+45);
  var view=new Date(today.getFullYear(),today.getMonth(),1);

  function sameDay(a,b){return a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()&&a.getDate()===b.getDate();}
  function selectable(date){ return date>=today && date<=maxDate && date.getDay()!==0; }

  function renderCal(){
    var y=view.getFullYear(), m=view.getMonth();
    $('#calTitle').textContent=MONL[m]+' '+y;
    var startDow=(new Date(y,m,1).getDay()+6)%7; // Monday=0
    var daysInMonth=new Date(y,m+1,0).getDate();
    var grid=$('#calDays'); grid.innerHTML='';
    for(var i=0;i<startDow;i++){ var sp=document.createElement('div'); sp.className='bk-cal-day empty'; grid.appendChild(sp); }
    for(var dn=1;dn<=daysInMonth;dn++){
      var date=new Date(y,m,dn);
      var b=document.createElement('button'); b.type='button'; b.className='bk-cal-day'; b.textContent=dn;
      if(sameDay(date,today)) b.classList.add('today');
      if(!selectable(date)){ b.classList.add('off'); b.disabled=true; }
      else {
        b.dataset.iso=date.toISOString();
        if(state.day && sameDay(new Date(state.day),date)) b.classList.add('sel');
        b.addEventListener('click',function(){ selectDay(this); });
      }
      grid.appendChild(b);
    }
    $('#calPrev').disabled = (y<today.getFullYear())||(y===today.getFullYear()&&m<=today.getMonth());
    $('#calNext').disabled = (new Date(y,m,1) >= new Date(maxDate.getFullYear(),maxDate.getMonth(),1));
  }
  $('#calPrev').addEventListener('click',function(){ if(this.disabled)return; view.setMonth(view.getMonth()-1); renderCal(); });
  $('#calNext').addEventListener('click',function(){ if(this.disabled)return; view.setMonth(view.getMonth()+1); renderCal(); });
  renderCal();

  /* ---- slots ---- */
  var AM=['09:30','10:00','10:30','11:00','11:30','12:00','12:30','13:00'];
  var PM=['16:00','16:30','17:00','17:30','18:00','18:30','19:00','19:30'];
  // La fecha del calendario se guarda como marca de tiempo (toISOString), que en
  // hora de Espana cae en el dia ANTERIOR a las 22:00Z. Para comparar dias (y
  // para guardarlos) usamos siempre el dia LOCAL en formato YYYY-MM-DD.
  function diaLocal(x){
    if(!x) return null;
    var d = (x instanceof Date) ? x : new Date(x);
    if(isNaN(d.getTime())) return null;
    var m = String(d.getMonth()+1).padStart(2,'0');
    var dd = String(d.getDate()).padStart(2,'0');
    return d.getFullYear() + '-' + m + '-' + dd;
  }
  // Horas ya cogidas ese dia (de verdad). Antes se marcaban al azar con una
  // formula "para que pareciera real": bloqueaba huecos libres sin sentido.
  var ocupadas = [];
  function esPasado(t){
    if(!state.day) return false;
    var hoy=new Date(); var d=new Date(state.day);
    if(d.toDateString()!==hoy.toDateString()) return false;
    var hm=String(t).split(':');
    var cuando=new Date(d); cuando.setHours(parseInt(hm[0],10)||0, parseInt(hm[1],10)||0, 0, 0);
    // Margen de media hora: no ofrecemos una llamada "ya mismo".
    return cuando.getTime() < (hoy.getTime() + 30*60000);
  }
  function buildSlots(){
    var amWrap=$('.bk-slots[data-period="am"]'); amWrap.innerHTML='';
    var pmWrap=$('.bk-slots[data-period="pm"]'); pmWrap.innerHTML='';
    function make(list,wrap){
      list.forEach(function(t){
        var b=document.createElement('button'); b.type='button'; b.className='bk-slot'; b.textContent=t;
        var noDisponible = ocupadas.indexOf(t)!==-1 || esPasado(t);
        if(noDisponible){
          b.classList.add('off');
          b.title = ocupadas.indexOf(t)!==-1 ? 'Esa hora ya esta cogida' : 'Esa hora ya ha pasado';
        } else {
          b.addEventListener('click',function(){ selectSlot(this,t); });
        }
        wrap.appendChild(b);
      });
    }
    make(AM,amWrap); make(PM,pmWrap);
  }
  // Consulta las horas cogidas del dia elegido y repinta. Si falla, se muestran
  // todas libres: mejor eso que inventarse ocupacion.
  function cargarOcupadas(){
    ocupadas = [];
    buildSlots();
    if(!state.day || !window.MechaAPI || !window.MechaAPI.client) return;
    window.MechaAPI.client.rpc('horas_llamada_ocupadas',{ p_fecha: diaLocal(state.day) })
      .then(function(res){
        if(res && !res.error && Array.isArray(res.data)) { ocupadas = res.data; buildSlots(); }
      }).catch(function(){});
  }
  buildSlots();

  function selectDay(el){
    $$('.bk-cal-day').forEach(function(x){x.classList.remove('sel');});
    el.classList.add('sel');
    state.day=el.dataset.iso; state.slot=null;
    $('#slotEmpty').hidden=true; $('#slotWrap').hidden=false;
    cargarOcupadas();
    updateSummary(); checkStep1();
  }
  function selectSlot(el,t){
    $$('.bk-slot').forEach(function(x){x.classList.remove('sel');});
    el.classList.add('sel');
    state.slot=t;
    updateSummary(); checkStep1();
  }

  function fmtLong(iso){
    var c=new Date(iso);
    return DOW[c.getDay()].charAt(0).toUpperCase()+DOW[c.getDay()].slice(1)+', '+c.getDate()+' de '+MONL[c.getMonth()];
  }
  function fmtShort(iso){
    var c=new Date(iso);
    return DOWS[c.getDay()].charAt(0)+DOWS[c.getDay()].slice(1).toLowerCase()+' '+c.getDate()+' '+MON[c.getMonth()];
  }

  function updateSummary(){
    var s=$('#summary'), w=$('#sumWhen'), m=$('#sumMeta');
    if(state.day&&state.slot){
      s.classList.remove('empty');
      w.textContent=fmtShort(state.day)+' · '+state.slot;
      m.textContent='Llamada de 20 min · hora peninsular (CET)';
    } else if(state.day){
      s.classList.remove('empty');
      w.textContent=fmtShort(state.day);
      m.textContent='Ahora elige una hora →';
    } else {
      s.classList.add('empty');
      w.textContent='Aún sin elegir';
      m.textContent='Elige día y hora para continuar';
    }
  }

  function checkStep1(){
    $('#toStep2').disabled = !(state.day && state.slot);
  }

  /* ---- tool chips ---- */
  var hints={
    'Booksy':'Perfecto. En la llamada te enseñamos cómo <b>traer tus clientes de Booksy</b> a Mecha en 10 minutos, con su historial.',
    'Fresha':'Genial. Te enseñamos cómo <b>traer tus clientes de Fresha</b> a Mecha en 10 minutos y centralizarlo todo.',
    'Otra':'Sin problema. Vemos cómo <b>migrar tus datos</b> desde tu app actual a Mecha de forma sencilla.',
    'Ninguna':'Estupendo. Te lo dejamos <b>montado y listo</b> para empezar desde cero, sin complicaciones.'
  };
  $$('#toolChips .bk-chip').forEach(function(ch){
    ch.addEventListener('click',function(){
      var was=this.classList.contains('sel');
      $$('#toolChips .bk-chip').forEach(function(x){x.classList.remove('sel');});
      var hint=$('#toolHint'), txt=$('#toolHintTxt');
      if(was){ state.tool=null; hint.classList.remove('show'); return; }
      this.classList.add('sel');
      state.tool=this.dataset.tool;
      txt.innerHTML=hints[state.tool]||'';
      hint.classList.add('show');
    });
  });

  /* ---- step navigation ---- */
  function gotoStep(n){
    $$('.bk-panel').forEach(function(p){p.classList.remove('show');});
    $('#p'+n).classList.add('show');
    var steps=$$('.bk-step');
    steps.forEach(function(st){
      var s=parseInt(st.dataset.s,10);
      st.classList.remove('active','done');
      if(s<n){ st.classList.add('done'); $('#n'+s).innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'; }
      else { $('#n'+s).textContent=s; if(s===n) st.classList.add('active'); }
    });
    $('#line1').classList.toggle('fill', n>=2);
    $('#line2').classList.toggle('fill', n>=3);
    $('.bk-main').scrollTop=0;
  }

  $('#toStep2').addEventListener('click',function(){ if(!this.disabled) gotoStep(2); });
  $('#backStep1').addEventListener('click',function(){ gotoStep(1); });

  /* ---- validation + confirm ---- */
  function validate(){
    var ok=true;
    [['fName',function(v){return v.trim().length>1;}],
     ['fSalon',function(v){return v.trim().length>0;}],
     ['fPhone',function(v){return PhoneE164.valid(document.getElementById('fPhone'));}],
     ['fEmail',function(v){return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.trim());}],
     ['fTeam',function(v){return v.trim().length>0;}]
    ].forEach(function(f){
      var el=$('#'+f[0]); var field=el.closest('.bk-field');
      if(!f[1](el.value)){ field.classList.add('invalid'); ok=false; }
      else field.classList.remove('invalid');
    });
    return ok;
  }
  $$('.bk-input,.bk-select').forEach(function(el){
    el.addEventListener('input',function(){ this.closest('.bk-field').classList.remove('invalid'); });
  });

  // Endpoint (OMNI/web_vercel) que crea el evento de Google Calendar + Meet y
  // envia la invitacion al cliente por email. Cuenta Google fija de Mecha.
  var MECHA_CALL_URL='https://www.novanoidai.com/api/public/mecha-call';
  $('#confirmBtn').addEventListener('click',async function(){
    if(!validate()){
      var first=$('.bk-field.invalid'); if(first) first.querySelector('input,select').focus();
      return;
    }
    var name=$('#fName').value.trim().split(' ')[0];
    // Fecha + hora elegidas -> ISO (hora local de Espana)
    var dt=null;
    if(state.day){ dt=new Date(state.day); if(state.slot){ var hm=String(state.slot).split(':'); dt.setHours(parseInt(hm[0],10)||0, parseInt(hm[1],10)||0, 0, 0); } }
    var fechaHoraISO = dt ? dt.toISOString() : null;
    // La solicitud debe quedar persistida antes de confirmar la llamada al cliente.
    var confirmBtn=$('#confirmBtn');
    confirmBtn.disabled=true;
    var solicitud={
      tipo:'reserva_llamada',
      nombre:$('#fName').value.trim(),
      salon:$('#fSalon').value.trim(),
      telefono:PhoneE164.e164($('#fPhone')),
      email:$('#fEmail').value.trim(),
      num_profesionales:$('#fTeam').value,
      herramienta_actual:state.tool||null,
      nota:$('#fNote').value.trim()||null,
      fecha_preferida:state.day?fmtLong(state.day):null,
      hora_preferida:state.slot||null,
      // La fecha en ISO va en meta: fecha_preferida es texto legible y no sirve
      // para saber que horas estan cogidas (ver horas_llamada_ocupadas).
      meta:{ fecha_iso: diaLocal(state.day) }
    };
    try {
      if(!window.MechaAPI) throw new Error('No se pudo conectar con el sistema de reservas.');
      var resultadoSolicitud=await window.MechaAPI.insertSolicitud(solicitud);
      if(resultadoSolicitud && resultadoSolicitud.error) throw resultadoSolicitud.error;
    } catch (e) {
      confirmBtn.disabled=false;
      alert('No hemos podido guardar tu solicitud. Comprueba tu conexión e inténtalo de nuevo.');
      return;
    }
    // Aviso por correo: a NOSOTROS con sus datos y a el con la confirmacion.
    // Antes solo se escribia la solicitud en la base y el correo dependia de un
    // endpoint de otro proyecto: si fallaba, no nos enteraba nadie.
    if(window.MechaAPI && window.MechaAPI.client){
      window.MechaAPI.client.functions.invoke('notificar-solicitud',{ body:{
        tipo:'reserva_llamada',
        nombre:$('#fName').value.trim(),
        email:$('#fEmail').value.trim(),
        telefono:PhoneE164.e164($('#fPhone')),
        salon:$('#fSalon').value.trim(),
        mensaje:$('#fNote').value.trim()||null,
        fecha_iso: diaLocal(state.day),
        hora: state.slot||null,
        herramienta: state.tool||null,
        num_profesionales: $('#fTeam').value||null
      }}).catch(function(){});
    }
    // Crea el evento + Google Meet y manda el link al cliente por email (no bloquea).
    try{
      fetch(MECHA_CALL_URL,{
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          nombre:$('#fName').value.trim(),
          email:$('#fEmail').value.trim(),
          telefono:PhoneE164.e164($('#fPhone')),
          salon:$('#fSalon').value.trim(),
          notas:$('#fNote').value.trim()||null,
          fecha_hora: fechaHoraISO
        })
      }).then(function(r){ return r.ok?r.json():null; }).then(function(d){
        if(d&&d.meetLink){
          var b=$('#doneMeet'); if(b){ b.href=d.meetLink; b.hidden=false; }
          // Solo prometemos el enlace de videollamada si ha llegado de verdad.
          var n=$('#doneNote');
          if(n) n.innerHTML='Gracias, <b>'+escHtml(name)+'</b>. Te hemos enviado a tu email la confirmacion y el <b>enlace de videollamada</b>. Es <b>gratis y sin compromiso</b>.';
        }
      }).catch(function(){});
    }catch(e){}
    $('#doneWhen').textContent=fmtLong(state.day)+' · '+state.slot+'h';
    $('#doneNote').innerHTML='Gracias, <b>'+escHtml(name)+'</b>. Hemos recibido tu solicitud y confirmaremos la llamada por email. Es <b>gratis y sin compromiso</b>.';
    gotoStep(3);
  });

  $('#againBtn').addEventListener('click',function(){
    state={day:null,slot:null,tool:null};
    $$('.bk-cal-day,.bk-slot,.bk-chip').forEach(function(x){x.classList.remove('sel');});
    $('#toolHint').classList.remove('show');
    ['fName','fSalon','fPhone','fEmail','fNote'].forEach(function(id){$('#'+id).value='';});
    $('#fTeam').value='';
    $('#slotWrap').hidden=true; $('#slotEmpty').hidden=false;
    view=new Date(today.getFullYear(),today.getMonth(),1); renderCal();
    updateSummary(); checkStep1();
    gotoStep(1);
  });
})();

/* Lo que antes iba en un atributo del HTML. */
(function () {
  var el = document.getElementById('fPhone');
  if (el) el.addEventListener('input', function () { el.value = el.value.replace(/[^0-9+\s]/g, ''); });
})();
