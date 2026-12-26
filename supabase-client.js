const SUPABASE_URL = 'https://klipfgvgysxlbfariigw.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_tHs1478nUT8gNYgs3pNbow_3J5T65oP';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
let currentUser = null, currentProfile = null, cloudBusy = false;

async function sendPasswordReset() {
  const email = document.getElementById('authEmail').value.trim();
  if (!email) return toast('Enter your staff email first.');
  const {error} = await sb.auth.resetPasswordForEmail(email, {redirectTo: location.origin + location.pathname});
  toast(error ? error.message : 'Password setup email sent. Check your inbox.');
}
async function authLogin() {
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;
  if (!email || !password) return toast('Enter your email and password.');
  const button = document.getElementById('loginButton');
  button.disabled = true; button.textContent = 'Signing in…';
  const {data,error} = await sb.auth.signInWithPassword({email,password});
  button.disabled = false; button.textContent = 'Log in securely';
  if (error) return toast(error.message);
  await openAuthenticatedWorkspace(data.user);
}
async function openAuthenticatedWorkspace(user) {
  currentUser = user;
  const {data:p,error} = await sb.from('profiles').select('id,email,display_name,role,approved').eq('id',user.id).single();
  if (error || !p) { await sb.auth.signOut(); return toast('Staff profile not found. Contact the NOVA Owner.'); }
  if (!p.approved) { await sb.auth.signOut(); return toast('Your NOVA staff account is awaiting approval.'); }
  currentProfile = p; role = p.role;
  document.getElementById('login').style.display='none';
  document.getElementById('app').style.display='flex';
  const name = p.display_name || p.email;
  ['userName','staffName'].forEach(id=>document.getElementById(id).textContent=name);
  ['userRole','staffRole'].forEach(id=>document.getElementById(id).textContent=role);
  ['userAvatar','staffAvatar'].forEach(id=>document.getElementById(id).textContent=initials(name));
  document.getElementById('workspacePill').textContent='● Cloud connected · '+role;
  document.getElementById('demoNotice').style.display='none';
  applyRoleVisibility();
  await loadCloudData();
  refreshIRacingDemoDrivers();
  if (['Owner','Team Management'].includes(role)) await syncApprovedApplications();
  renderAll();
}
function applyRoleVisibility() {
  const manager=['Owner','Team Management'].includes(role);
  document.querySelectorAll('#page-drivers .toolbar .btn.primary').forEach(x=>x.style.display=manager?'':'none');
  document.querySelectorAll('#page-recruitment .toolbar .btn.primary').forEach(x=>x.style.display=manager?'':'none');
  document.querySelectorAll('[data-page="recruitment"]').forEach(x=>x.style.display=manager?'':'none');
  document.querySelectorAll('#page-settings .btn.danger').forEach(x=>x.style.display='none');
}
async function logout() {
  await sb.auth.signOut(); currentUser=null; currentProfile=null;
  document.getElementById('app').style.display='none'; document.getElementById('login').style.display='grid';
  document.getElementById('authPassword').value='';
}
async function loadCloudData() {
  cloudBusy=true;
  try {
    const [d,r,z]=await Promise.all([sb.from('drivers').select('*').order('created_at'),sb.from('races').select('*').order('created_at'),sb.from('results').select('*').order('created_at')]);
    if(d.error)throw d.error; if(r.error)throw r.error; if(z.error)throw z.error;
    db.drivers=d.data||[]; db.races=r.data||[];
    db.results=(z.data||[]).map(x=>({...x,classResult:x.class_result}));
    if(['Owner','Team Management'].includes(role)) {
      const a=await sb.from('applications').select('*').order('created_at');
      if(a.error)throw a.error; db.applications=a.data||[];
    } else db.applications=[];
    localStorage.setItem(KEY,JSON.stringify(db));
  } catch(e) { toast('Could not load cloud data: '+(e.message||e)); }
  finally { cloudBusy=false; }
}
async function syncTable(table,rows,mapper=x=>x) {
  // Upsert only. Never infer deletions from a possibly incomplete local cache.
  const payload=rows.map(mapper);
  if(payload.length) {
    const {error}=await sb.from(table).upsert(payload);
    if(error)throw error;
  }
}
async function persist() {
  localStorage.setItem(KEY,JSON.stringify(db)); renderAll();
  if(!currentUser||cloudBusy)return;
  try {
    await syncTable('drivers',db.drivers);
    await syncTable('races',db.races);
    await syncTable('results',db.results,x=>{const {classResult,...rest}=x;return {...rest,class_result:classResult};});
    if(['Owner','Team Management'].includes(role)) await syncTable('applications',db.applications);
    toast('Saved to NOVA cloud database');
  } catch(e) { toast('Cloud save failed: '+(e.message||e)); await loadCloudData(); renderAll(); }
}
async function saveModal(e) {
  e.preventDefault(); const data={};
  document.querySelectorAll('#modalFields input,#modalFields select,#modalFields textarea').forEach(x=>data[x.id.slice(2)]=x.value);
  const list=db[kind];
  const previousRating=kind==='drivers'&&editing?String((list.find(x=>x.id===editing)||{}).irating??''):'';
  if(editing) { const i=list.findIndex(x=>x.id===editing); if(i>=0)list[i]={...list[i],...data}; }
  else list.push({id:crypto.randomUUID(),...data});
  if(kind==='drivers') {
    const driver=editing?list.find(x=>x.id===editing):list[list.length-1];
    if(driver && (!editing || String(data.irating??'')!==previousRating)) {
      driver.irating_source='manual';
      driver.irating_updated_at=driver.irating?new Date().toISOString():null;
      driver.irating_sync_status=driver.iracing_customer_id?'pending_authorization':'not_connected';
    }
  }
  closeModal(); await persist();
}
async function deleteItem(k,id) {
  if(k==='drivers'&&!['Owner','Team Management'].includes(role))return toast('You cannot manage drivers.');
  if(k==='applications'&&!['Owner','Team Management'].includes(role))return toast('You cannot manage recruitment.');
  if(!confirm('Delete this item? This cannot be undone.'))return;
  if(currentUser && !cloudBusy) {
    const {error}=await sb.from(k).delete().eq('id',id);
    if(error)return toast('Cloud delete failed: '+error.message);
  }
  db[k]=db[k].filter(x=>x.id!==id);
  localStorage.setItem(KEY,JSON.stringify(db)); renderAll(); toast('Item deleted');
}
function applicationAnswer(a, label) {
  const answers=a.raw_answers && typeof a.raw_answers==='object' ? a.raw_answers : {};
  return answers[label] == null ? '' : String(answers[label]).trim();
}
function driverFromApplication(a) {
  const rawRating=applicationAnswer(a,'Current Sports Car iRating') || a.irating || '';
  const parsedRating=parseInt(String(rawRating).replace(/[^0-9]/g,''),10);
  const name=applicationAnswer(a,'Full Name') || a.name || 'NOVA Driver';
  const sr=applicationAnswer(a,'Current Safety Rating');
  const category=applicationAnswer(a,'Main Racing Category') || a.category || '';
  const discord=applicationAnswer(a,'Discord Username');
  const iracingId=applicationAnswer(a,'iRacing Customer ID');
  const iracingUsername=applicationAnswer(a,'iRacing Username');
  const notes=[
    discord && 'Discord: '+discord,
    iracingUsername && 'iRacing: '+iracingUsername,
    applicationAnswer(a,'Country') && 'Country: '+applicationAnswer(a,'Country'),
    applicationAnswer(a,'Current License Class') && 'License: '+applicationAnswer(a,'Current License Class'),
    applicationAnswer(a,'Which cars do you mainly drive?') && 'Main cars: '+applicationAnswer(a,'Which cars do you mainly drive?')
  ].filter(Boolean).join(' | ');
  return {
    application_id:a.id,
    discord_username:discord || null,
    iracing_customer_id:iracingId || null,
    iracing_username:iracingUsername || null,
    name,
    irating:Number.isFinite(parsedRating)?parsedRating:null,
    sr:sr || null,
    category:category || null,
    status:'Active',
    notes:notes || 'Approved NOVA Racing application'
  };
}
async function syncOneApprovedApplication(a) {
  if(!a || a.status!=='Approved')return;
  // Preserve a manager's Active/Inactive choice when re-syncing an approved application.
  const {data:existing,error:lookupError}=await sb.from('drivers')
    .select('id,status')
    .eq('application_id',a.id)
    .maybeSingle();
  if(lookupError)throw lookupError;
  const driver=driverFromApplication(a);
  driver.status=existing?.status || 'Active';
  const {data,error}=await sb.from('drivers')
    .upsert(driver,{onConflict:'application_id'})
    .select()
    .single();
  if(error)throw error;
  const index=db.drivers.findIndex(d=>d.application_id===a.id || d.id===data.id);
  if(index>=0)db.drivers[index]=data; else db.drivers.push(data);
}
async function syncApprovedApplications() {
  for(const a of db.applications.filter(x=>x.status==='Approved')) {
    await syncOneApprovedApplication(a);
  }
  localStorage.setItem(KEY,JSON.stringify(db));
}
async function changeApp(id,status) {
  if(!['Owner','Team Management'].includes(role))return toast('You cannot manage recruitment.');
  const a=db.applications.find(x=>x.id===id);
  if(!a)return;
  const previous=a.status;
  a.status=status;
  try {
    const {error}=await sb.from('applications').update({status}).eq('id',id);
    if(error)throw error;
    if(status==='Approved') await syncOneApprovedApplication(a);
    localStorage.setItem(KEY,JSON.stringify(db)); renderAll();
    toast(status==='Approved'?'Application approved · driver added to roster':'Application updated');
  } catch(e) {
    a.status=previous;
    renderAll();
    toast('Could not update application: '+(e.message||e));
  }
}
function openDriver(d={}) {
  if(!['Owner','Team Management'].includes(role))return toast('You cannot manage drivers.');
  const f=field('name','Driver name','text',d.name)+field('discord_username','Discord username','text',d.discord_username)+field('iracing_customer_id','iRacing Customer ID','text',d.iracing_customer_id)+field('iracing_username','iRacing username','text',d.iracing_username)+field('irating','Sports Car iRating','number',d.irating)+field('sr','Safety rating','text',d.sr)+field('category','Main category','select',d.category||'GT3',['GT3','GT4','Porsche Cup','LMP2','GTP','Formula','Other'])+field('status','Team status','select',d.status||'Active',['Active','Inactive'])+field('notes','Notes','textarea',d.notes);
  openModal(d.id?'Edit driver':'Add driver',f,'drivers',d.id);
}
async function importData(e) {
  const f=e.target.files[0]; if(!f)return; const reader=new FileReader();
  reader.onload=async()=>{try{const d=JSON.parse(reader.result);if(!d.drivers||!d.races||!d.results||!d.applications)throw Error();db={...seed,...d};await persist();toast('Backup restored');}catch(x){toast('Invalid backup or cloud restore failed');}e.target.value='';};
  reader.readAsText(f);
}
sb.auth.onAuthStateChange(async(event,session)=>{
  if(event==='PASSWORD_RECOVERY') {
    const password=prompt('Choose a new password (at least 8 characters):');
    if(password&&password.length>=8){const {error}=await sb.auth.updateUser({password});toast(error?error.message:'Password updated. Log in with your new password.');await sb.auth.signOut();}
    else if(password)toast('Password must be at least 8 characters.');
  } else if(event==='SIGNED_IN'&&session&&!currentUser) await openAuthenticatedWorkspace(session.user);
});
(async()=>{const {data:{session}}=await sb.auth.getSession();if(session)await openAuthenticatedWorkspace(session.user);})();

// Show the complete Google Forms application answers in the recruitment table.
function renderApplications() {
  const table = document.getElementById('applicationsTable');
  if (!table) return;
  table.innerHTML = db.applications.length ? [...db.applications].reverse().map(a => {
    const answers = a.raw_answers && typeof a.raw_answers === 'object'
      ? Object.entries(a.raw_answers).filter(([question, answer]) =>
          question && answer !== null && String(answer).trim() !== '')
      : [];
    const details = answers.length
      ? '<details style="margin-top:7px;max-width:440px"><summary style="cursor:pointer;color:#b78aff;font-size:12px">View full application (' + answers.length + ' answers)</summary><div style="padding:10px 0;display:grid;gap:9px">' +
        answers.map(([question, answer]) =>
          '<div><div style="font-size:11px;color:#a99ab9;margin-bottom:3px">' + esc(question) +
          '</div><div style="font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere">' + esc(String(answer)) + '</div></div>'
        ).join('') + '</div></details>'
      : (a.source === 'google_sheets'
          ? '<div class="muted small" style="margin-top:5px">No form answers attached</div>'
          : '');
    return '<tr><td><strong>' + esc(a.name) + '</strong>' + details + '</td><td>' +
      esc(a.irating || '—') + '</td><td>' + esc(a.category || '—') + '</td><td>' +
      esc(a.date || '—') + '</td><td>' + statusTag(a.status) + '</td><td>' +
      '<select class="search" style="min-width:110px;padding:6px" onchange="changeApp(\'' +
      a.id + '\',this.value)"><option ' + (a.status === 'Pending' ? 'selected' : '') +
      '>Pending</option><option ' + (a.status === 'Approved' ? 'selected' : '') +
      '>Approved</option><option ' + (a.status === 'Rejected' ? 'selected' : '') +
      '>Rejected</option></select></td></tr>';
  }).join('') : '<tr><td colspan="6" class="empty">No applications yet.</td></tr>';
}

/**
 * Live iRacing sync is deliberately not simulated.
 * This becomes an OAuth-backed server action once NOVA has an approved
 * iRacing OAuth client. Never place client secrets in this public GitHub app.
 */
async function syncAllDriverIRatings() {
  const withIds=db.drivers.filter(d=>d.status==='Active'&&d.iracing_customer_id);
  if(!withIds.length) return toast('Add an iRacing Customer ID to an active driver first.');
  toast('iRacing live sync is not connected yet. NOVA needs an approved iRacing OAuth client before ratings can be retrieved securely.');
}


/* Interactive iRacing connection preview. This is intentionally a mock flow:
   it does not call iRacing, store tokens, or update any driver's real rating. */
function runIRacingConnectionDemo() {
  const select=document.getElementById('iracingDemoDriver');
  const panel=document.getElementById('iracingDemoResult');
  if(!select||!panel)return;
  const driver=db.drivers.find(d=>String(d.id)===select.value);
  if(!driver){panel.innerHTML='<strong>No driver selected</strong><p class="small muted">Add or sync a NOVA driver first.</p>';return;}
  const demoRating=2145;
  panel.innerHTML='<div class="small" style="color:#f0ca78;font-weight:800;letter-spacing:1px">STEP 1 · DEMO AUTHORIZATION</div><strong>iRacing authorization preview</strong><p class="small muted">In the real version, '+esc(driver.name)+' would be redirected to the official iRacing login. This preview skips external login.</p><div class="bar"><span style="width:50%"></span></div>';
  setTimeout(()=>{
    panel.innerHTML='<div class="small" style="color:#77e1ae;font-weight:800;letter-spacing:1px">STEP 2 · DEMO AUTHORIZED</div><strong>NOVA access approved</strong><p class="small muted">A real flow would now exchange the authorization code securely through Supabase.</p><div class="bar"><span style="width:100%"></span></div>';
  },650);
  setTimeout(()=>{
    panel.innerHTML='<div class="small" style="color:#77e1ae;font-weight:800;letter-spacing:1px">STEP 3 · SAMPLE SYNC COMPLETE</div><strong>'+esc(driver.name)+'</strong><div class="statnum" style="font-size:28px;margin:6px 0">'+demoRating.toLocaleString()+'</div><span class="tag warn">FICTIONAL DEMO RATING</span><p class="small muted" style="margin:8px 0 0">Sports Car iRating · Example only. No driver data was changed or saved.</p>';
  },1350);
}
function refreshIRacingDemoDrivers() {
  const select=document.getElementById('iracingDemoDriver');
  if(!select)return;
  const active=db.drivers.filter(d=>d.status==='Active');
  select.innerHTML=active.length?active.map(d=>'<option value="'+esc(d.id)+'">'+esc(d.name)+'</option>').join(''):'<option value="">No active NOVA drivers found</option>';
}


// irstats-assisted update: staff verify the rating visible on the public profile.
async function lookupIRStats(driverId) {
  const driver=db.drivers.find(d=>String(d.id)===String(driverId));
  if(!driver)return toast('Driver not found.');
  const lookupName=driver.iracing_username||driver.name||'';
  window.open('https://irstats.com/','_blank','noopener');
  const entered=prompt('Search for '+lookupName+' on irstats.com. If the public profile is visible, enter the Sports Car iRating shown there. Leave blank to cancel.');
  if(entered===null||!entered.trim())return;
  const rating=Number(entered.trim().replace(/,/g,''));
  if(!Number.isInteger(rating)||rating<0||rating>10000)return toast('Enter a valid whole-number iRating.');
  const updatedAt=new Date().toISOString();
  const patch={irating:rating,irating_source:'irstats',irating_updated_at:updatedAt,irating_sync_status:'connected'};
  if(currentUser) {
    const {error}=await sb.from('drivers').update(patch).eq('id',driver.id);
    if(error)return toast('Could not save the rating. Run the latest NOVA iRating migration first: '+error.message);
  }
  Object.assign(driver,patch);
  localStorage.setItem(KEY,JSON.stringify(db));
  renderAll();
  toast('Sports Car iRating updated for '+driver.name+'.');
}
