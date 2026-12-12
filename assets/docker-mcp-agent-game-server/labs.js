(()=>{
const $=s=>document.querySelector(s);

const raw={
  "smoke": [
    {
      "action": "smoke_test",
      "state": "done",
      "result": {
        "success": false,
        "stages": [
          "login_tcp",
          "account_login",
          "game_login",
          "character_selection"
        ],
        "duration_ms": 3678,
        "error": "Exception"
      }
    },
    {
      "action": "smoke_test",
      "state": "done",
      "result": {
        "success": true,
        "stages": [
          "login_tcp",
          "account_login",
          "game_login",
          "character_selection",
          "enter_game"
        ],
        "duration_ms": 3685
      }
    }
  ],
  "generations": [
    {
      "generation": "G1",
      "build": "image",
      "product": 0,
      "cpp": 0,
      "apply_s": 0,
      "run": "R1",
      "start_s": 31,
      "binary": "image"
    },
    {
      "generation": "G2",
      "build": "compiled",
      "product": 2,
      "cpp": 23,
      "apply_s": 2000,
      "run": null,
      "start_s": null,
      "binary": "B1"
    },
    {
      "generation": "G3",
      "build": "compiled",
      "product": 2,
      "cpp": 23,
      "apply_s": 928,
      "run": "R2",
      "start_s": 30,
      "binary": "B2"
    },
    {
      "generation": "G4",
      "build": "reused",
      "product": 2,
      "cpp": 23,
      "apply_s": 3,
      "run": "R3",
      "start_s": 43,
      "binary": "B2"
    }
  ],
  "trace": [
    {
      "time": "2026-11-25T01:43:22.702030438Z",
      "event": "container_started"
    },
    {
      "time": "2026-11-25T01:43:23.491+00:00",
      "event": "apply_finished",
      "build": "image",
      "generation": "G1"
    },
    {
      "time": "2026-11-25T01:43:27.126123Z",
      "event": "server_started",
      "generation": "G1",
      "run": "R1"
    },
    {
      "time": "2026-11-25T01:44:30+00:00",
      "event": "server_ready",
      "generation": "G1",
      "run": "R1"
    },
    {
      "time": "2026-11-25T01:45:47.497+00:00",
      "event": "server_stopped",
      "generation": "G1",
      "run": "R1"
    },
    {
      "time": "2026-11-25T01:45:48.853446Z",
      "event": "server_started",
      "generation": "G1",
      "run": "R2"
    },
    {
      "time": "2026-11-25T01:46:21+00:00",
      "event": "server_ready",
      "generation": "G1",
      "run": "R2"
    },
    {
      "time": "2026-11-25T01:46:35.066+00:00",
      "event": "server_stopped",
      "generation": "G1",
      "run": "R2"
    },
    {
      "time": "2026-11-25T01:46:36.239+00:00",
      "event": "released"
    }
  ]
};
const stages={login_tcp:'连接登录服',account_login:'账号登录',game_login:'游戏服登录',character_selection:'选角',enter_game:'进服'};
const dom=(tag,prop,text)=>{const e=document.createElement(tag);e.className=prop||'';if(text!=null)e.textContent=text;return e};
function pick(id,title,options,start,render){
 const wrap=$('#'+id),bar=dom('div','bar');
 const titleEl=dom('b','',title);bar.append(titleEl);
 const group=dom('div','picks');group.setAttribute('role','group');group.setAttribute('aria-label',title);
 const readout=dom('div','result');readout.setAttribute('aria-live','polite');
 const items=options.map((label,n)=>{const b=dom('button','',label);b.type='button';group.append(b);b.onclick=()=>activate(n);return b});
 function activate(n){items.forEach((item,i)=>item.setAttribute('aria-pressed',String(n===i)));readout.replaceChildren();render(n,readout)}
 bar.append(group);wrap.append(bar,readout);activate(start);
}
pick('smoke','你会怎样验收？',['只看任务状态','核对进服结果'],1,(n,d)=>{
 const a=dom('div','pair');d.append(a);
 raw.smoke.forEach((j,i)=>{
  const r=j.result;const pass=n?r.success&&r.stages.includes('enter_game'):j.state==='done';
  const tile=dom('div',pass?'pass':'fail');
  tile.append(dom('b','',String.fromCharCode(65+i)+' · '+(n?(pass?'确认进服':'未确认进服'):'任务已完成')));
  tile.append(dom('span','',n?('最后记录为'+stages[r.stages.at(-1)]):'state = '+j.state));a.append(tile)
 });
 d.append(dom('p','',n?'两份任务都返回了结果。只有 B 记录了进入游戏。':'如果把任务完成直接当成进服成功，A 就会被误报为通过。'))
});
const receipts=dom('details','receipts');receipts.append(dom('summary','','查看这两份脱敏回执'),dom('pre','',JSON.stringify(raw.smoke,null,2)));$('#smoke').append(receipts);
pick('versions','沿版本追查运行记录',raw.generations.map(r=>r.generation),1,(i,d)=>{
 const f=raw.generations[i], explain=['镜像基线启动成功。任务时间戳精确到秒，应用的起止时刻落在同一秒。','编译生成了 B1。没有找到以 G2 为运行版本的启动回执，后续启动选择的是 G3。','本轮编译出 B2。虽然变更清单中的文件数量没有增加，C++ 内容指纹变了。','相对 G3，仅一份 Lua 内容摘要不同。C++ 指纹和 Build ID 保持一致，继续使用 B2。'];
 d.append(dom('b','',f.generation+'　→　'+(f.binary==='image'?'镜像原版':f.binary)+'　→　'+(f.run?f.run+' 已就绪':'无启动记录')),dom('p','',explain[i]));
 d.append(dom('small','', '应用任务用时 '+ (f.apply_s?f.apply_s.toLocaleString('zh-CN')+' 秒':'不足以从秒级时间戳区分')+'　 •　'+(f.run?'启动任务用时 '+f.start_s+' 秒':'没有启动任务用时')))
});
const lab=$('#manifest');lab.append(dom('b','','试着改一份上传清单'));
const form=dom('div','fields');lab.append(form);
function field(t,choices){
 const label=dom('label','',t);const select=dom('select');choices.forEach((x,i)=>select.add(new Option(x,String(i))));label.append(select);form.append(label);return select
}
const word=field('词表文件',['保留上一轮修改','恢复镜像词表','从运行目录移除']);
const cpp=field('可执行程序',['沿用上一版','切回镜像原版']);
const preview=dom('pre','');const result=dom('p','');result.setAttribute('aria-live','polite');lab.append(preview,result);
function show(){
 const i=word.selectedIndex;const p={product:[{op:'put',path:'data/script/chat.lua'}]};
 if(i!==1)p.product.push({op:i===0?'put':'delete',path:'data/script/words.lua'});
 if(cpp.selectedIndex)p.cpp=[];
 preview.textContent='{\n  "product": [\n    '+p.product.map(x=>JSON.stringify(x)).join(',\n    ')+'\n  ]'+(cpp.selectedIndex?',\n  "cpp": []':'')+'\n}';
 result.textContent=['词表继续使用上传的改动。','镜像里原本的词表重新出现。','运行目录中不再包含这个词表。'][i]+(cpp.selectedIndex?'程序改用镜像原版。':'程序沿用上一版，首次应用使用镜像原版。')
}
word.onchange=cpp.onchange=show;show();lab.append(dom('small','','本地推演，不会上传文件，也不会操作服务器。'));
const turns=raw.trace.filter(x=>x.run).slice(0,5);
const displayTime=t=>new Date(t.replace(/(\.\d{3})\d+Z$/, "$1Z")).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
pick('trace','选择观察时刻',turns.map(r=>displayTime(r.time)),3,(i,d)=>{
 const turn=turns[i],label={server_started:'进程已启动，等待就绪',server_ready:'本轮服务已就绪',server_stopped:'本轮进程已停止'}[turn.event];
 d.append(dom('b','',turn.generation+'  /  '+turn.run+'　'+label));
 d.append(dom('p','',['此时容器已启动，游戏进程刚刚启动。','R1 已通过服务就绪检查，还要用客户端验证进服。','租约还在。停掉游戏进程后，容器继续待命。','R1 的旧日志里已有就绪标记，R2 仍在启动。此时尚不能报告新一轮已就绪。','R2 已收到自己的就绪信号。现在可以开始本轮进服冒烟。'][i]))
});
})();
