#!/bin/sh
# load.sh <vault>: copy the built plugin into a vault through Obsidian's own adapter, (re)load it.
# --rebuild also rebuilds every open Base tab (an open view keeps the old code until it is rebuilt; this resets
# those tabs, so use it in the test vault only). Development only; a real install is through BRAT.
VAULT="$1"
SRC="$(cd "$(dirname "$0")/.." && pwd)"
REBUILD=false; [ "$2" = "--rebuild" ] && REBUILD=true
obsidian vault="$VAULT" eval code='(async()=>{const REBUILD='"$REBUILD"';const fs=require("fs");const src='"\"$SRC/\""';const dir=app.vault.configDir+"/plugins/decision-maker";if(!(await app.vault.adapter.exists(dir)))await app.vault.adapter.mkdir(dir);for(const f of ["main.js","manifest.json","styles.css"])await app.vault.adapter.write(dir+"/"+f,fs.readFileSync(src+f,"utf8"));await app.plugins.loadManifests();if(app.plugins.plugins["decision-maker"]){await app.plugins.disablePlugin("decision-maker");await app.plugins.enablePlugin("decision-maker");}else{await app.plugins.enablePluginAndSave("decision-maker");}if(REBUILD)for(const leaf of app.workspace.getLeavesOfType("bases"))await leaf.rebuildView();return "loaded "+app.plugins.manifests["decision-maker"].version+" enabled="+!!app.plugins.plugins["decision-maker"];})()'
