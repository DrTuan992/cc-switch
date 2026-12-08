import { expect, it } from "vitest";
import { Manager, type Bridge, type Store } from "../src/manager";
it("restores a valid saved state over invalid managed live values without changing other YAML", async () => {
 let store: Store = {version:1,root:"",snapshots:{}};
 let text = "model: first\nmemory: {enabled: true}\n";
 const path = "C:/isolated/config.yaml";
 const bridge: Bridge = {
  hints: async()=>[], loadStore:async()=>structuredClone(store),saveStore:async(s)=>{store=structuredClone(s);},
  discover:async()=>({root:"C:/isolated",profiles:[{name:"default",path,text}]}),
  commit:async(_,edits)=>{expect(edits[0].before).toContain("model: 42"); text=edits[0].after;return [{path,status:"written"}];},
 };
 const manager=new Manager(bridge);
 await manager.open("C:/isolated");
 text="model: 42\nproviders: []\nmemory: {enabled: true}\n";
 await manager.sync(path);
 expect(text).toContain("model: first");
 expect(text).toContain("enabled: true");
});
