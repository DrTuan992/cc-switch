use super::*;
use tempfile::TempDir;
#[test]
fn catalog_is_bundled_read_only_and_retains_native_identities() {
 let (_d,r)=fixture();
 let before=fs::read(r.join("config.yaml")).unwrap();
 let data=catalog(path_string(&r)).unwrap();
 assert!(data["source"].as_str().unwrap().contains("snapshot"));
 let providers=data["providers"].as_array().unwrap();
 assert_eq!(providers.len(),51);
 for id in ["nous","openai-codex","anthropic","openrouter"] {
  assert!(providers.iter().any(|p|p["id"]==id));
 }
 assert_eq!(fs::read(r.join("config.yaml")).unwrap(),before);
 assert!(!r.join("desired.json").exists());
}

fn fixture() -> (TempDir, PathBuf) {
 let d=TempDir::new().unwrap();let r=d.path().join("hermes");fs::create_dir(&r).unwrap();fs::write(r.join("config.yaml"),"model: first\nmemory: {enabled: false}\n").unwrap();
 let p=r.join("profiles/coder");fs::create_dir_all(&p).unwrap();fs::write(p.join("SOUL.md"),"identity").unwrap();fs::write(p.join("profile.yaml"),"").unwrap();
 fs::create_dir_all(r.join("profiles/logs-only")).unwrap();(d,r)
}
#[test]
fn post_persist_failure_restores_current_target() {
 let (_d,r)=fixture();
 let p=discover_root(&r).unwrap().profiles.into_iter().find(|p|p.name=="default").unwrap();
 let before=p.text.clone();
 let edit=Edit{path:p.path.clone(),before:before.clone(),after:"model: next\nmemory: {enabled: false}\n".into()};
 let results=commit_changes_with(&r,&[edit],|path,data|{atomic_write(path,data)?;Err(IO_ERROR.into())}).unwrap();
 assert_eq!(read_config(Path::new(&p.path)).unwrap(),before);
 assert_eq!(results[0].status,"failed (rolled-back; check backup)");
}
#[test]
fn restore_replaces_invalid_managed_shape_preserving_other_settings() {
 let (_d,r)=fixture();let path=r.join("config.yaml");
 fs::write(&path,"model: 42\nproviders: []\nmemory: {enabled: false}\n").unwrap();
 let p=discover_root(&r).unwrap().profiles.into_iter().find(|p|p.name=="default").unwrap();
 let edit=Edit{path:p.path,before:p.text,after:"model: restored\nproviders: {}\nmemory: {enabled: false}\n".into()};
 assert_eq!(commit_changes(&r,&[edit]).unwrap()[0].status,"written");
}
#[test]
fn oversized_write_is_rejected_before_replacing_readable_store() {
 let d=TempDir::new().unwrap();let p=d.path().join("desired.json");
 atomic_write(&p,b"original").unwrap();
 let data=vec![b'x';4*1024*1024+1];
 assert!(atomic_write(&p,&data).is_err());
 assert_eq!(read_config(&p).unwrap().as_deref(),Some("original"));
}
#[test] fn native_shape_validation_matches_renderer(){for s in ["model: {}\nproviders: {a: {key_env: 42}}","fallback_providers: [{provider: nous}]","custom_providers: [{name: x}]","model: {provider: []}"]{assert!(parse_yaml(s).is_err());}}
#[test] fn later_io_failure_rolls_back_prior_write_and_keeps_backup(){let (_d,r)=fixture();let found=discover_root(&r).unwrap();let p=found.profiles.iter().find(|p|p.name=="default").unwrap();let other=found.profiles.iter().find(|p|p.name=="coder").unwrap();let before=p.text.clone();let edits=vec![Edit{path:p.path.clone(),before:before.clone(),after:"model: next\nmemory: {enabled: false}".into()},Edit{path:other.path.clone(),before:None,after:"model: another".into()}];let mut count=0;let results=commit_changes_with(&r,&edits,|path,data|{count+=1;if count==2{Err(IO_ERROR.into())}else{atomic_write(path,data)}}).unwrap();assert_eq!(results[0].status,"rolled-back");assert!(results[1].status.starts_with("failed"));assert_eq!(read_config(Path::new(&p.path)).unwrap(),before);assert!(Path::new(results[0].backup.as_ref().unwrap()).exists());assert!(!Path::new(&other.path).exists());}
#[test] fn sync_never_changes_auth_env_or_memory_files(){let (_d,r)=fixture();for name in ["auth.json",".env","SOUL.md"]{fs::write(r.join(name),"private-value").unwrap();}let p=discover_root(&r).unwrap().profiles.into_iter().find(|p|p.name=="default").unwrap();let e=Edit{path:p.path,before:p.text,after:"model: changed\nmemory: {enabled: false}\nproviders: {}\nfallback_providers: []".into()};commit_changes(&r,&[e]).unwrap();for name in ["auth.json",".env","SOUL.md"]{assert_eq!(fs::read_to_string(r.join(name)).unwrap(),"private-value");}}
#[test] fn identity_discovery_and_active_profile_root(){let (_d,r)=fixture();let list=discover_root(&r).unwrap();assert_eq!(list.profiles.len(),2);assert_eq!(resolve_root(&r.join("profiles/coder")).unwrap(),r.canonicalize().unwrap());assert!(list.profiles.iter().any(|p|p.name=="coder"&&p.text.is_none()));}
#[test] fn dict_edit_restore_backups_preserve_other_sections(){let (_d,r)=fixture();let p=r.join("config.yaml");let before=read_config(&p).unwrap();let e=Edit{path:path_string(&p.canonicalize().unwrap()),before:before.clone(),after:"model: restored\nproviders:\n  openai-codex: {extra: yes}\nfallback_providers: []\ncustom_providers: []\nmemory: {enabled: false}\n".into()};let out=commit_changes(&r,&[e]).unwrap();assert_eq!(out[0].status,"written");assert_eq!(fs::read_to_string(out[0].backup.as_ref().unwrap()).unwrap(),before.unwrap());assert!(fs::read_to_string(&p).unwrap().contains("openai-codex"));}
#[test] fn all_prevalidated_no_partial_on_invalid_last(){let (_d,r)=fixture();let p=r.join("config.yaml");let before=read_config(&p).unwrap();let edits=vec![Edit{path:path_string(&p.canonicalize().unwrap()),before:before.clone(),after:"model: next\nmemory: {enabled: false}".into()},Edit{path:path_string(&r.join("profiles/coder/config.yaml")),before:None,after:"model: [secret".into()}];assert!(commit_changes(&r,&edits).is_err());assert_eq!(read_config(&p).unwrap(),before);}
#[test] fn refuse_nonprovider_modifications_and_stale_reads(){let (_d,r)=fixture();let p=r.join("config.yaml");let e=Edit{path:path_string(&p.canonicalize().unwrap()),before:read_config(&p).unwrap(),after:"model: next\nmemory: {enabled: true}".into()};assert!(commit_changes(&r,&[e]).is_err());let e=Edit{path:path_string(&p.canonicalize().unwrap()),before:Some("model: stale".into()),after:"model: next".into()};assert!(commit_changes(&r,&[e]).is_err());}
#[test] fn refuse_traversal_and_prefix_siblings(){let (_d,r)=fixture();assert!(resolve_root(&r.join("../hermes")).is_err());let sibling=r.with_file_name("hermes-other");fs::create_dir(&sibling).unwrap();fs::write(sibling.join("config.yaml"),"model: private").unwrap();let e=Edit{path:path_string(&sibling.join("config.yaml")),before:Some("model: private".into()),after:"model: next".into()};assert!(commit_changes(&r,&[e]).is_err());}
#[test] fn yaml_rejects_duplicate_multi_document_and_unsafe_shapes_without_secret_errors(){for s in ["model: 42\nsecret: sensitive","model: first\nmodel: sensitive","model: x\n---\nmodel: sensitive","providers: []\nsecret: sensitive","fallback_providers: [sensitive]"]{let error=parse_yaml(s).unwrap_err();assert!(!error.contains("sensitive"));}}
#[cfg(windows)]
#[test] fn junction_escape_is_rejected(){
 // The rejection logic (no_links on discover/resolve) is what this test
 // checks; junction CREATION itself is an environment capability. `cmd
 // mklink /J` failed on one CI runner image, so fall back to PowerShell's
 // New-Item -ItemType Junction (no admin needed) and only skip — with
 // diagnostics — when neither creator is available.
 use std::process::Command;let (_d,r)=fixture();let outside=r.with_file_name("outside");fs::create_dir(&outside).unwrap();fs::write(outside.join("config.yaml"),"model: secret").unwrap();let link=r.join("profiles/linked");
 let mk=Command::new("cmd").args(["/C","mklink","/J"]).arg(&link).arg(&outside).output().unwrap();
 let created=if mk.status.success(){true}else{
  let ps=format!("New-Item -ItemType Junction -Path '{}' -Value '{}' -ErrorAction Stop | Out-Null",link.display(),outside.display());
  let p=Command::new("powershell").args(["-NoProfile","-NonInteractive","-Command",&ps]).output().unwrap();
  p.status.success()
 };
 if !created{eprintln!("junction creation unavailable on this runner; skipping escape test. mklink status={:?} stdout={:?} stderr={:?}",mk.status,String::from_utf8_lossy(&mk.stdout),String::from_utf8_lossy(&mk.stderr));return;}
 assert!(discover_root(&r).is_err());
}
#[cfg(unix)]
#[test] fn config_symlink_is_rejected(){use std::os::unix::fs::symlink;let (_d,r)=fixture();fs::remove_dir_all(r.join("profiles")).unwrap();let p=r.join("config.yaml");fs::rename(&p,r.join("original")).unwrap();symlink(r.join("original"),&p).unwrap();assert!(discover_root(&r).is_err());}
#[test] fn lone_env_state_or_soul_never_qualifies_but_yaml_anchors_do(){let d=TempDir::new().unwrap();let r=d.path().join("proj");fs::create_dir(&r).unwrap();
 for name in [".env","state.db","SOUL.md","auth.json"]{fs::write(r.join(name),"x").unwrap();}
 assert!(discover_root(&r).is_err());
 fs::create_dir_all(r.join("profiles/dev")).unwrap();fs::write(r.join("profiles/dev/.env"),"X=1").unwrap();fs::write(r.join("profiles/dev/SOUL.md"),"soul").unwrap();
 fs::write(r.join("config.yaml"),"model: m\n").unwrap();
 assert_eq!(discover_root(&r).unwrap().profiles.len(),1);
 fs::write(r.join("profiles/dev/config.yaml"),"model: dev\n").unwrap();
 assert_eq!(discover_root(&r).unwrap().profiles.len(),2);
 fs::remove_file(r.join("config.yaml")).unwrap();fs::write(r.join("profile.yaml"),"providers: {}\n").unwrap();
 assert!(discover_root(&r).is_ok());}
#[test] fn store_permissions_and_atomic_replacement(){let d=TempDir::new().unwrap();let p=d.path().join("desired.json");atomic_write(&p,b"one").unwrap();atomic_write(&p,b"two").unwrap();assert_eq!(fs::read_to_string(&p).unwrap(),"two");#[cfg(unix)]{use std::os::unix::fs::PermissionsExt;assert_eq!(fs::metadata(&p).unwrap().permissions().mode()&0o777,0o600);}}
