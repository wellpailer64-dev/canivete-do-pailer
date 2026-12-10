"""Insere MOGRTs na timeline aberta do app, cada um no seu tempo e com os campos preenchidos.

    py -3.13 tools/agente/mogrt_inserir.py LISTA.mogrts.json [--porta 9333]

LISTA = [{"path": ".mogrt", "st": segundos, "campos": {"Nome do campo": "valor"}}] (o reel_fala.py grava ao lado do .vknv
quando o roteiro tem "gc_mogrt" / "destaque_mogrt"). Depois salva o projeto (veSaveProject).
"""
import argparse, json, subprocess, sys

KV = r"D:/Kanivete/Plugins/kanicode/plugins/kanivete/kanivete.py"

JS = r"""(async()=>{const L=%s;const out=[];let TOP=null,SQ=null;
for(const it of L){if(it.seq&&it.seq!==VE.activeSequence){const q=VE.sequences.find(x=>x.id===it.seq);if(q){veSeqSalvarAtiva();veSeqAplicar(q);}}/* várias timelines no mesmo projeto */
 if(TOP===null||SQ!==VE.activeSequence){SQ=VE.activeSequence;TOP=Math.max(...VE.clips.filter(x=>!x.x||x.x!=='a').map(x=>x.tr||0))+1;}VE.playhead=it.st;const antes=new Set(VE.clips);const m=await veMogrtAbrir(it.path,{inserir:true,pasta:null});
 if(!m){out.push('falhou '+it.path);continue;}
 const c=VE.clips.find(x=>!antes.has(x)&&x.x!=='a');/* antes pegava o último clipe (um boom) quando não achava, OP 30/11 */
 if(!c){out.push('sem clipe novo '+it.path);continue;}
 const base=veCompBase(m);
 for(const [nome,val] of Object.entries(it.campos||{})){const ct=base.mogrt.controles.find(x=>x.nome===nome);
  if(ct){veCompEssFim();veCompEssDefinir(c,ct.id,'v',val,false);}else out.push('sem campo '+nome);}
 veCompEssFim();c.tr=TOP;c.st=veSnapFrame(it.st);/* 1º inserido caía no fim (playhead ignorado), OP 30/11 */veEnsureTrackIndex(TOP,{refresh:true});out.push(base.mogrt.nome||m.name,'@'+c.st.toFixed(2),'tr'+c.tr);}
veRelayout();veSeqSalvarAtiva();if(typeof veSaveProject==='function')await veSaveProject();
return out.join(' ');})()"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("lista")
    ap.add_argument("--porta", default="9333")
    a = ap.parse_args()
    lista = json.load(open(a.lista, encoding="utf-8"))
    r = subprocess.run([sys.executable, KV, "js", JS % json.dumps(lista, ensure_ascii=False), "--porta", a.porta],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    print(r.stdout.strip() or r.stderr.strip())


if __name__ == "__main__":
    main()
