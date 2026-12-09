//! Native safety boundary. Only discovered config.yaml files can be written.
//! No shell provider commands, network calls, auth.json or .env reads/writes.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{collections::BTreeSet, fs, io::Write, path::{Component, Path, PathBuf}, sync::Mutex};
use tauri::Manager;
// Only a decisive YAML anchor qualifies a folder as a Hermes home. Generic
// files like .env/state.db/SOUL.md/auth.json exist in any dev project; a lone
// one must never let sync create or overwrite config.yaml there.
const IDENTITY: &[&str]=&["config.yaml", "profile.yaml"];
const MANAGED: &[&str]=&["providers","custom_providers","model","fallback_providers","fallback_model"];
const IO_ERROR: &str="Cannot safely access the file; secret contents are not displayed.";
const YAML_ERROR: &str="Invalid YAML or structure; no files were written.";
type R<T>=Result<T,String>;
fn io<T>(r:std::io::Result<T>)->R<T>{r.map_err(|_|IO_ERROR.into())}
fn path_string(p:&Path)->String{p.to_string_lossy().into_owned()}
fn clean(p:&Path)->R<()> {
 if !p.is_absolute()||p.components().any(|c|matches!(c,Component::ParentDir)) {return Err("The path must be absolute and must not contain parent traversal.".into());}Ok(())
}
fn linked(meta:&fs::Metadata)->bool {
 #[cfg(windows)] {use std::os::windows::fs::MetadataExt;meta.file_attributes()&0x400!=0}
 #[cfg(not(windows))] {meta.file_type().is_symlink()}
}
fn no_links(p:&Path)->R<()> {
 clean(p)?;
 for a in p.ancestors() {match fs::symlink_metadata(a) {Ok(m)=>if linked(&m){return Err("Symbolic links, junctions and reparse points are not allowed.".into());},Err(e) if e.kind()==std::io::ErrorKind::NotFound=>{},Err(_)=>return Err(IO_ERROR.into())}}
 Ok(())
}
fn identity(p:&Path)->bool {IDENTITY.iter().any(|name|fs::symlink_metadata(p.join(name)).map(|m|m.is_file()&&!linked(&m)).unwrap_or(false))}
fn resolve_root(input:&Path)->R<PathBuf> {
 no_links(input)?;let mut root=io(input.canonicalize())?;
 if root.parent().and_then(Path::file_name).is_some_and(|n|n=="profiles") {root=root.parent().and_then(Path::parent).ok_or(IO_ERROR)?.to_path_buf();}
 no_links(&root)?;Ok(root)
}
#[derive(Clone,Serialize)]
struct Profile {name:String,path:String,text:Option<String>}
#[derive(Serialize)]
struct Discovery {root:String,profiles:Vec<Profile>}
fn read_config(p:&Path)->R<Option<String>> {
 no_links(p)?;
 match fs::read_to_string(p) {Ok(s)=>{if s.len()>4*1024*1024 {Err("The configuration file is too large.".into())}else{Ok(Some(s))}},Err(e) if e.kind()==std::io::ErrorKind::NotFound=>Ok(None),Err(_)=>Err(IO_ERROR.into())}
}
fn discover_root(input:&Path)->R<Discovery> {
 let root=resolve_root(input)?;let mut profiles=Vec::new();
 if identity(&root) {let p=root.join("config.yaml");profiles.push(Profile{name:"default".into(),path:path_string(&p),text:read_config(&p)?});}
 let folder=root.join("profiles");no_links(&folder)?;
 if folder.exists() {
 for entry in io(fs::read_dir(&folder))? {let entry=io(entry)?;let p=entry.path();no_links(&p)?;
 if io(entry.file_type())?.is_dir()&&identity(&p){let config=p.join("config.yaml");profiles.push(Profile{name:entry.file_name().to_string_lossy().into_owned(),path:path_string(&config),text:read_config(&config)?});}}
 }
 profiles.sort_by(|a,b|a.path.cmp(&b.path));
 if profiles.is_empty(){return Err("No Hermes configuration found. Choose an existing Hermes root or profile.".into());}
 Ok(Discovery{root:path_string(&root),profiles})
}
fn provider_shape(v:&serde_yaml::Value)->R<()> {
 let m=v.as_mapping().ok_or(YAML_ERROR)?;
 for field in ["provider","name","model","default","default_model","api","url","base_url","transport","api_mode","key_env","api_key","key_cmd"] {
 if let Some(x)=m.get(&serde_yaml::Value::String(field.into())) {if !x.is_string(){return Err(YAML_ERROR.into());}}
 }
 Ok(())
}
fn parse_yaml(text:&str)->R<serde_yaml::Value> {
 let v:serde_yaml::Value=serde_yaml::from_str(text).map_err(|_|YAML_ERROR.to_string())?;
 let m=v.as_mapping().ok_or(YAML_ERROR)?;
 let key=|s:&str|serde_yaml::Value::String(s.into());
 if let Some(p)=m.get(&key("providers")){let map=p.as_mapping().ok_or(YAML_ERROR)?;for (id,value) in map {if !id.is_string(){return Err(YAML_ERROR.into());}provider_shape(value)?;}}
 for name in ["custom_providers","fallback_providers"] {if let Some(p)=m.get(&key(name)){let a=p.as_sequence().ok_or(YAML_ERROR)?;
 for x in a {provider_shape(x)?;let fields=if name=="custom_providers"{["name","base_url"]}else{["provider","model"]};for field in fields{if !x.get(field).and_then(serde_yaml::Value::as_str).is_some_and(|s|!s.is_empty()){return Err(YAML_ERROR.into());}}}
 }}
 if let Some(p)=m.get(&key("model")){if p.is_mapping(){provider_shape(p)?;}else if !p.is_string()&&!p.is_null(){return Err(YAML_ERROR.into());}}
 Ok(v)
}
fn unmanaged(mut v:serde_yaml::Value)->serde_yaml::Value {if let Some(m)=v.as_mapping_mut(){for k in MANAGED {m.remove(&serde_yaml::Value::String((*k).into()));}}v}
fn private(p:&Path,dir:bool)->R<()> {
 #[cfg(unix)] {use std::os::unix::fs::PermissionsExt;io(fs::set_permissions(p,fs::Permissions::from_mode(if dir{0o700}else{0o600})))?;}
 #[cfg(windows)] {
 use std::os::windows::process::CommandExt;
 let user=std::env::var("USERNAME").map_err(|_|IO_ERROR)?;let domain=std::env::var("USERDOMAIN").map_err(|_|IO_ERROR)?;
 let grant=format!("{}\\{}:{}",domain,user,if dir{"(OI)(CI)F"}else{"F"});
 let out=std::process::Command::new("icacls.exe").arg(p).args(["/inheritance:r","/grant:r"]).arg(grant).creation_flags(0x08000000).output().map_err(|_|IO_ERROR)?;
 if !out.status.success(){return Err("Cannot restrict file permissions; writing stopped.".into());}
 }
 Ok(())
}
fn atomic_write(p:&Path,bytes:&[u8])->R<()> {
 if bytes.len()>4*1024*1024 {return Err("The configuration file is too large.".into());}
 no_links(p)?;let parent=p.parent().ok_or(IO_ERROR)?;
 let mut tmp=io(tempfile::NamedTempFile::new_in(parent))?;private(tmp.path(),false)?;
 io(tmp.write_all(bytes))?;io(tmp.as_file().sync_all())?;
 no_links(p)?;tmp.persist(p).map_err(|_|IO_ERROR.to_string())?;
 if io(fs::read(p))?!=bytes {return Err("File read-back does not match; check the backup.".into());}Ok(())
}
#[derive(Clone,Deserialize)]
struct Edit {path:String,before:Option<String>,after:String}
#[derive(Serialize)]
struct ApplyResult {path:String,status:String,backup:Option<String>}
fn commit_changes(input:&Path,edits:&[Edit])->R<Vec<ApplyResult>> {
 commit_changes_with(input, edits, atomic_write)
}
fn commit_changes_with<F>(input:&Path,edits:&[Edit],mut writer:F)->R<Vec<ApplyResult>>
where F: FnMut(&Path, &[u8]) -> R<()> {
 let discovery=discover_root(input)?;let root=PathBuf::from(&discovery.root);
 let allow:BTreeSet<_>=discovery.profiles.iter().map(|p|p.path.clone()).collect();let mut seen=BTreeSet::new();
 // Preflight every target, CAS and schema before writing even a backup.
 for e in edits {
 let p=Path::new(&e.path);no_links(p)?;
 if !p.starts_with(&root)||!allow.contains(&e.path)||!seen.insert(&e.path){return Err("The file is not in the allowed profile list.".into());}
 if read_config(p)?!=e.before {return Err("The configuration has changed; reload before syncing.".into());}
 let before=match &e.before{Some(s)=>{let v:serde_yaml::Value=serde_yaml::from_str(s).map_err(|_|YAML_ERROR.to_string())?;if !v.is_mapping(){return Err(YAML_ERROR.into());}v},None=>serde_yaml::Value::Mapping(Default::default())};let after=parse_yaml(&e.after)?;
 if unmanaged(before)!=unmanaged(after){return Err("Changes outside provider, model and fallback settings are not allowed.".into());}
 }
 let mut results:Vec<ApplyResult>=Vec::new();
 // Backups remain private and retained even if a later write is rolled back.
 for e in edits {
 let p=Path::new(&e.path);
 let backup=if let Some(old)=&e.before {let b=p.with_file_name(format!("config.yaml.ccsw-{}.bak",uuid::Uuid::new_v4()));atomic_write(&b,old.as_bytes())?;Some(path_string(&b))}else{None};
 results.push(ApplyResult{path:e.path.clone(),status:"not-written".into(),backup});
 }
 for (i,e) in edits.iter().enumerate() {
 // Recheck after backup creation. Another Hermes writer is never overwritten.
 let write=read_config(Path::new(&e.path)).and_then(|s|if s==e.before{writer(Path::new(&e.path),e.after.as_bytes())}else{Err("The file changed after preflight validation.".into())});
 if write.is_err() {
 results[i].status="failed (check backup)".into();
 // The writer may have persisted successfully before read-back failed.
 // Restore this target only if it still contains exactly our intended bytes.
 let current=Path::new(&e.path);
 match read_config(current) {
  Ok(s) if s.as_deref()==Some(e.after.as_str()) => {
   let restored=match &e.before {Some(old)=>atomic_write(current,old.as_bytes()),None=>io(fs::remove_file(current))};
   results[i].status=if restored.is_ok(){"failed (rolled-back; check backup)"}else{"rollback-failed (check backup)"}.into();
  },
  Ok(s) if s==e.before => {},
  _ => {results[i].status="rollback-failed (check backup)".into();}
 }
 for j in (0..i).rev(){let prior=&edits[j];let p=Path::new(&prior.path);
 let rollback=read_config(p).and_then(|s|if s.as_deref()==Some(prior.after.as_str()){match &prior.before{Some(old)=>atomic_write(p,old.as_bytes()),None=>io(fs::remove_file(p))}}else{Err(IO_ERROR.into())});
 results[j].status=if rollback.is_ok(){"rolled-back"}else{"rollback-failed (check backup)"}.into();}
 return Ok(results);
 }
 results[i].status="written".into();
 }
 Ok(results)
}
#[derive(Default)]
struct Safety {roots:BTreeSet<PathBuf>}
#[tauri::command]
fn catalog(root:String)->R<Value> {
 // Bundled data only: never execute or import code from the selected home.
 // Keep the root argument aligned with IPC without reading it or auth files.
 let _=root;
 serde_json::from_str(include_str!("../provider-catalog.json")).map_err(|_|"The bundled provider catalog is invalid.".into())
}
#[tauri::command]
fn hints()->Vec<String> {
 let mut paths=Vec::new();if let Some(p)=std::env::var_os("HERMES_HOME"){paths.push(PathBuf::from(p));}
 if let Some(p)=dirs::data_local_dir(){paths.push(p.join("hermes"));}if let Some(p)=dirs::home_dir(){paths.push(p.join(".hermes"));}
 let mut roots=BTreeSet::new();for p in paths{if let Ok(r)=resolve_root(&p){if discover_root(&r).is_ok(){roots.insert(path_string(&r));}}}roots.into_iter().collect()
}
#[tauri::command]
fn discover(root:String,state:tauri::State<Mutex<Safety>>)->R<Discovery>{let found=discover_root(Path::new(&root))?;state.lock().map_err(|_|IO_ERROR)?.roots.insert(PathBuf::from(&found.root));Ok(found)}
#[tauri::command]
fn commit(root:String,edits:Vec<Edit>,state:tauri::State<Mutex<Safety>>)->R<Vec<ApplyResult>>{
 let guard=state.lock().map_err(|_|IO_ERROR)?;let p=PathBuf::from(&root);
 if !guard.roots.contains(&p){return Err("Select a Hermes root explicitly before writing.".into());}commit_changes(&p,&edits)
}
fn store_path(app:&tauri::AppHandle)->R<PathBuf>{let dir=app.path().app_data_dir().map_err(|_|IO_ERROR)?;no_links(&dir)?;io(fs::create_dir_all(&dir))?;private(&dir,true)?;Ok(dir.join("desired.json"))}
#[tauri::command]
fn load_store(app:tauri::AppHandle,state:tauri::State<Mutex<Safety>>)->R<Value>{let _lock=state.lock().map_err(|_|IO_ERROR)?;let p=store_path(&app)?;match read_config(&p)?{Some(s)=>serde_json::from_str(&s).map_err(|_|"The CCSW store is corrupted; it will not be overwritten.".into()),None=>Ok(json!({"version":1,"root":"","snapshots":{}}))}}
#[tauri::command]
fn save_store(app:tauri::AppHandle,store:Value,state:tauri::State<Mutex<Safety>>)->R<()> {
 let _lock=state.lock().map_err(|_|IO_ERROR)?;
 if store.get("version")!=Some(&json!(1))||!store.get("snapshots").is_some_and(Value::is_object){return Err("The CCSW store is invalid.".into());}
 let p=store_path(&app)?;if let Some(old)=read_config(&p)?{let b=p.with_file_name("desired.previous.json");atomic_write(&b,old.as_bytes())?;}
 let bytes=serde_json::to_vec_pretty(&store).map_err(|_|IO_ERROR)?;atomic_write(&p,&bytes)
}
pub fn run(){tauri::Builder::default().plugin(tauri_plugin_single_instance::init(|app,_,_|{if let Some(w)=app.get_webview_window("main"){let _=w.set_focus();}})).manage(Mutex::new(Safety::default())).invoke_handler(tauri::generate_handler![hints,catalog,discover,commit,load_store,save_store]).run(tauri::generate_context!()).expect("CCSW Tuan V1 could not start");}
#[cfg(test)] mod tests;
