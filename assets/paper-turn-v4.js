/* FX Review — interactive paper fold. Canvas affects only the moving leaf;
   the real page, link targets and reader are never replaced by the canvas. */
(() => {
  "use strict";

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const atlas = new Image();
  atlas.decoding = "async";
  atlas.src = new URL("paper-page-atlas-01.webp", document.currentScript.src).href;
  const tile = {w:128,h:207,columns:5,rows:6};
  const ready = img => Boolean(img?.complete && img?.naturalWidth);
  const rect = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];

  function clip(poly, signed, threshold, greater) {
    const out = [];
    for (let i = 0; i < poly.length; i += 1) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const da = signed(a) - threshold, db = signed(b) - threshold;
      const ina = greater ? da >= 0 : da <= 0;
      const inb = greater ? db >= 0 : db <= 0;
      if (ina) out.push(a);
      if (ina !== inb) {
        const t = da / (da - db);
        out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    }
    return out;
  }

  function path(ctx, points) {
    if (points.length < 3) return false;
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
    ctx.closePath();
    return true;
  }

  function painted(ctx, points, draw) {
    if (!path(ctx, points)) return;
    ctx.save();
    ctx.clip();
    draw();
    ctx.restore();
  }

  function openLeaf(book, oldPage, belowPage, reversePage, indices, forward, lower, single) {
    // Canvas and artwork already share the cover's CSS perspective. Measure
    // their unprojected layout boxes so the printed image never shifts on lift.
    const pageStyle = getComputedStyle(oldPage), bookStyle=getComputedStyle(book);
    const page = {width:parseFloat(pageStyle.width),height:parseFloat(pageStyle.height)};
    const area = {width:parseFloat(bookStyle.width)};
    const front = oldPage.querySelector("img"), under = belowPage?.querySelector("img");
    const reverse = reversePage.querySelector("img");
    if (!page.width || !page.height || !front || !reverse) return null;
    for (const im of [front,under,reverse]) if(im && im.loading!=="eager") im.loading="eager";
    const w = page.width, h = page.height, offset = oldPage.offsetLeft;
    const scale = Math.min(devicePixelRatio || 1, 1.8);
    const canvas = document.createElement("canvas");
    canvas.className = "paper-leaf";
    canvas.setAttribute("aria-hidden", "true");
    canvas.width = Math.ceil(area.width * scale);
    canvas.height = Math.ceil(h * scale);
    canvas.style.height = h + "px";
    const ctx = canvas.getContext("2d", {alpha: true});
    if (!ctx) return null;
    book.append(canvas);
    const cover=book.hasAttribute("data-cover");

    const direction = forward ? -1 : 1;
    const travel = (single ? 2 : 2.09) * w;
    const corner = [forward ? w : 0, lower ? h : 0];
    const bounds = rect(w, h);
    const image = (im, index, mirrored = false) => {
      ctx.save();
      if (mirrored) {
        ctx.translate(w,0);
        ctx.scale(-1,1);
      }
      if (!im) {
        // Inside cover, not an additional numbered page.
        ctx.fillStyle="#151d21";
        ctx.fillRect(0,0,w,h);
      } else if (ready(im)) ctx.drawImage(im,0,0,w,h);
      else if (ready(atlas)) {
        ctx.drawImage(atlas,(index%tile.columns)*tile.w,Math.floor(index/tile.columns)*tile.h,tile.w,tile.h,0,0,w,h);
      } else {
        // Network still cold: keep the paper motion and shading, even before
        // the atlas has arrived. Upgrade to real pixels on the very next frame.
        ctx.fillStyle=im.closest("article")?.dataset.paperTone || "#f4f2ec";
        ctx.fillRect(0,0,w,h);
      }
      ctx.restore();
    };

    function draw(distance, vertical) {
      const dx = clamp(distance, 0.05, travel);
      const progress = dx / travel;
      if(cover)book.style.setProperty("--cover-open",String(Math.min(1,progress*2.7)));
      const dy = Math.sin(Math.PI * progress) * (lower ? -1 : 1) * Math.min(w * .16, 72)
        + clamp(vertical, -h * .19, h * .19) * (1 - progress) * .55;
      const target = [corner[0] + direction * dx, corner[1] + dy];
      const mid = [(corner[0] + target[0]) / 2, (corner[1] + target[1]) / 2];
      const mag = Math.hypot(dx, dy);
      const nx = (corner[0] - target[0]) / mag, ny = (corner[1] - target[1]) / mag;
      const origin = mid[0] * nx + mid[1] * ny;
      const signed = p => p[0] * nx + p[1] * ny - origin;
      const frontShape = clip(bounds, signed, 0, false);
      const turned = clip(bounds, signed, 0, true);
      const fade = Math.min(1, dx / (w * .20), (travel - dx) / (w * .18));
      const edge = Math.min(32, w * .081);
      const lighting = Math.max(0, fade);
      const gradient = (from, to, stops) => {
        const g = ctx.createLinearGradient(mid[0]+nx*from, mid[1]+ny*from, mid[0]+nx*to, mid[1]+ny*to);
        for (const [k, color] of stops) g.addColorStop(k, color);
        return g;
      };
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, canvas.width/scale, canvas.height/scale);
      if (single) {
        ctx.fillStyle="#0b1114";
        ctx.fillRect(0,0,area.width,h);
      }
      // Once past the binding, track the same reverse side into the viewport
      // instead of swapping to a flat copy when the animation completes.
      const camera = single ? -direction*Math.max(0,2*progress-1)*w : 0;
      ctx.translate(offset+camera,0);

      // Flat sheet underneath, with the contact shadow cast by the fold.
      image(under,indices[1]);
      ctx.fillStyle = gradient(0, edge*2.9, [[0, "rgba(5,10,11,"+(.55*lighting)+")"],[.32,"rgba(5,10,11,"+(.19*lighting)+")"],[1,"transparent"]]);
      painted(ctx, turned, () => ctx.fillRect(0, 0, w, h));
      painted(ctx, frontShape, () => {
        image(front,indices[0]);
        ctx.fillStyle = gradient(-edge, 0, [[0,"transparent"],[.66,"rgba(3,8,9,"+(.11*lighting)+")"],[1,"rgba(3,8,9,"+(.39*lighting)+")"]]);
        ctx.fillRect(0, 0, w, h);
      });

      // Reflect successive fibers of the reverse side across the crease, with
      // additional compression close to the binding, as a curved paper lip.
      const bend = single ? Math.max(.001, edge * (.33 + lighting * .51) * Math.min(1,(1-progress)*9)) : edge * (.33 + lighting * .51);
      const project = t => -t + bend * .76 * (1 - Math.exp(-t / bend));
      const max = Math.max(0, ...turned.map(signed));
      const cuts = [0, bend*.15, bend*.33, bend*.60, bend*.95, bend*1.45, bend*2.2, bend*3.4, bend*5.5, max]
        .filter(t => t >= 0 && t <= max);
      const reflected = (p) => {
        const t = signed(p);
        const k = project(t)-t;
        return [p[0]+k*nx,p[1]+k*ny];
      };
      if (turned.length >= 3 && lighting > 0.01) {
        ctx.save();
        ctx.shadowColor = "rgba(0,0,0,"+(.44*lighting)+")";
        ctx.shadowBlur = edge*scale*1.05;
        ctx.shadowOffsetX = direction*4*scale;
        ctx.shadowOffsetY = 3*scale;
        if (path(ctx,turned.map(reflected))) {
          ctx.fillStyle = "#dad6c9";
          ctx.fill();
        }
        ctx.restore();
      }
      for (let j=1; j<cuts.length; j++) {
        const a=cuts[j-1], b=cuts[j];
        if (b-a < .0001) continue;
        const strip=clip(clip(turned,signed,a-.42,true),signed,b+.42,false);
        const s=(project(b)-project(a))/(b-a), t=project(a)-s*a, q=s-1;
        if (strip.length<3) continue;
        ctx.save();
        ctx.transform(1+q*nx*nx,q*nx*ny,q*nx*ny,1+q*ny*ny,(t-q*origin)*nx,(t-q*origin)*ny);
        painted(ctx,strip,() => image(reverse,indices[2],true));
        ctx.restore();
      }
      painted(ctx, turned.map(reflected), () => {
        ctx.fillStyle = gradient(-w, 0, [[0, "rgba(12,19,20,"+(.35*lighting)+")"],[.70,"rgba(8,15,17,"+(.25*lighting)+")"],[.93,"rgba(242,238,220,"+(.10*lighting)+")"],[.987,"rgba(255,248,232,"+(.40*lighting)+")"],[1,"rgba(15,17,18,"+(.24*lighting)+")"]]);
        // Include the reflected portion that passes on top of the opposite leaf.
        ctx.fillRect(-w,-h,w*3,h*3);
      });
    }
    return {w,h,travel,draw,close: () => {
      canvas.remove();
      if(cover)book.style.removeProperty("--cover-open");
    }};
  }

  window.installFXPaper = ({book, pages, current, spread, open, reduce}) => {
    let gesture = null, motion = null, raf = 0, swallowUntil = 0;
    pages.forEach((page,i)=>{
      page.style.setProperty("--paper-x",((i%tile.columns)/(tile.columns-1)*100)+"%");
      page.style.setProperty("--paper-y",(Math.floor(i/tile.columns)/(tile.rows-1)*100)+"%");
      page.classList.add("paper-preview");
    });
    const valid = i => i >= 0 && i < pages.length;
    const blocked = () => Boolean(document.querySelector("dialog[open]"));
    const step = forward => {
      const active = spread(current());
      return forward ? active.at(-1) + 1 : active[0] - 1;
    };
    const clear = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (motion) motion.leaf.close();
      motion=null;
      gesture=null;
      book.classList.remove("paper-held");
      book.removeAttribute("data-turning");
    };

    function mount(target, lower, direct=false) {
      if ((!direct && reduce.matches) || blocked()) return null;
      const before = spread(current()), after = spread(target);
      const forward = after[0] > before[0];
      const single=before.length===1 && after.length===1;
      const oldIndex=forward ? before.at(-1) : before[0];
      // Keep adjacent content separate from the printed reverse. The next leaf
      // is visible under it, while the reverse is the one placed in view.
      const underIndex=single ? target+(forward?1:-1)
        : (after.length===1 ? -1 : (forward ? after.at(-1) : after[0]));
      const reverseIndex=single ? target : (forward ? after[0] : after.at(-1));
      const indices=[oldIndex,underIndex,reverseIndex];
      const [old,under,reverse]=indices.map(i=>pages[i]);
      const leaf = openLeaf(book,old,under,reverse,indices,forward,lower,single);
      if (!leaf) return null;
      motion = {leaf,target,d:0,dy:0,settling:false};
      book.dataset.turning = forward ? "forward" : "backward";
      return motion;
    }

    function settle(commit) {
      const state = motion;
      if (!state) return;
      if (reduce.matches) {
        const to=state.target;
        clear();
        if (commit) open(to);
        return;
      }
      state.settling=true;
      state.commit=commit;
      const max = state.leaf.travel, begin=state.d, dy=state.dy;
      const end=commit?max:0;
      const length = commit ? 260 + 300*(1-begin/max) : 220;
      let began;
      function frame(time) {
        if (state!==motion) return;
        began ??= time;
        const p = Math.min(1,(time-began)/length);
        const ease = 1 - Math.pow(1-p,2.65);
        state.leaf.draw(begin+(end-begin)*ease,dy*(1-ease));
        if (p<1) raf=requestAnimationFrame(frame);
        else {
          const to=state.target;
          clear();
          if (commit) open(to);
        }
      }
      if (raf) cancelAnimationFrame(raf);
      raf=requestAnimationFrame(frame);
    }

    function jump(forward) {
      if (blocked() || motion || gesture) return;
      const target=step(forward);
      if (!valid(target)) return;
      const m=mount(target, true);
      if (m) settle(true);
      else open(target);
    }

    function begin(e) {
      swallowUntil=0;
      if (!e.isPrimary || e.button !== 0 || blocked() || e.target.closest("button,input,select,textarea")) return;
      if(motion?.settling) {
        const to=motion.commit?motion.target:null;
        clear();
        if(to!==null)open(to);
      }
      if(motion) return;
      const node=document.elementFromPoint(e.clientX,e.clientY);
      const article=node?.closest("article");
      if(!article||!book.contains(article))return;
      const box=article.getBoundingClientRect();
      if(e.pointerType==="mouse" && !e.target.closest("a")) e.preventDefault();
      gesture={id:e.pointerId,x:e.clientX,y:e.clientY,lower:e.clientY>=box.y+box.height*.48,
        target:null,d:0,dy:0,prevX:e.clientX,prevT:e.timeStamp,lastT:e.timeStamp,speed:0,w:box.width};
    }

    function move(e) {
      const g=gesture;
      if (!g || g.id!==e.pointerId) return;
      const dx=e.clientX-g.x, dy=e.clientY-g.y;
      if(g.target===null) {
        if(Math.abs(dy)>13 && Math.abs(dy)>Math.abs(dx)*.92) {clear();return;}
        if(Math.abs(dx)<10 || Math.abs(dx)<Math.abs(dy)*1.24) return;
        g.forward=dx<0;
        g.target=step(g.forward);
        if(!valid(g.target)) {clear();return;}
        mount(g.target,g.lower,true);
        book.classList.add("paper-held");
        if(e.pointerType!=="touch") {try {book.setPointerCapture(e.pointerId);} catch {}}
      }
      if (e.cancelable) e.preventDefault();
      const impulse=(e.clientX-g.prevX)/Math.max(9,e.timeStamp-g.prevT);
      g.speed=g.speed*.45+impulse*.55;
      g.prevX=e.clientX;g.prevT=e.timeStamp;g.lastT=e.timeStamp;
      g.d=Math.max(0,g.forward?-dx:dx);g.dy=dy;
      if (!motion) return;
      const m=motion;
      m.d=Math.min(m.leaf.w*1.46,g.d*1.02);
      m.dy=dy;
      if(raf) cancelAnimationFrame(raf);
      raf=requestAnimationFrame(() => {
        raf=0;
        if(m===motion) m.leaf.draw(m.d,m.dy);
      });
    }

    function end(e, cancel=false) {
      const g=gesture;
      if(!g || g.id!==e.pointerId) return;
      gesture=null;
      book.classList.remove("paper-held");
      if(g.target===null) return;
      swallowUntil=performance.now()+270;
      const velocity=e.timeStamp-g.lastT<100 ? (g.forward?-g.speed:g.speed) : 0;
      const commit=!cancel && (g.d>=g.w*.30 || (g.d>Math.max(45,g.w*.13) && velocity>.28));
      if(motion) settle(commit);
      else if(commit) open(g.target);
    }

    // Use touch events for Safari/WebViews; claim only an explicitly
    // horizontal drag. Keep normal scroll, pinch zoom and source taps native.
    const touchPointer=(event,touch)=>({
      pointerId:touch.identifier,clientX:touch.clientX,clientY:touch.clientY,
      pointerType:"touch",button:0,isPrimary:true,target:event.target,timeStamp:event.timeStamp,
      cancelable:event.cancelable,preventDefault:()=>event.preventDefault()
    });
    book.addEventListener("touchstart",e=>{
      if(e.touches.length!==1){clear();return;}
      begin(touchPointer(e,e.changedTouches[0]));
    },{passive:true});
    window.addEventListener("touchmove",e=>{
      if(!gesture)return;
      if(e.touches.length!==1){clear();return;}
      const t=Array.from(e.changedTouches).find(x=>x.identifier===gesture.id);
      if(t)move(touchPointer(e,t));
    },{passive:false});
    for(const kind of ["touchend","touchcancel"])window.addEventListener(kind,e=>{
      if(!gesture)return;
      const t=Array.from(e.changedTouches).find(x=>x.identifier===gesture.id);
      if(t)end(touchPointer(e,t),kind==="touchcancel");
      else if(kind==="touchcancel")clear();
    },{passive:true});
    book.addEventListener("pointerdown",e=>{if(e.pointerType!=="touch")begin(e);});
    book.addEventListener("dragstart",e=>{if(e.target.closest("article img,article a"))e.preventDefault();});
    window.addEventListener("pointermove",e=>{if(e.pointerType!=="touch")move(e);},{passive:false});
    window.addEventListener("pointerup",e=>{if(e.pointerType!=="touch")end(e);});
    window.addEventListener("pointercancel",e=>{if(e.pointerType!=="touch")end(e,true);});
    book.addEventListener("click",e=>{
      if(performance.now()<swallowUntil){e.preventDefault();e.stopImmediatePropagation();}
    },true);
    let width=window.innerWidth;
    window.addEventListener("resize",()=>{if(width!==window.innerWidth){width=window.innerWidth;clear();}},{passive:true});
    window.addEventListener("blur",clear);
    window.addEventListener("keydown",e=>{if(e.key==="Escape"&&motion&&!blocked())clear();});
    reduce.addEventListener("change",clear);
    return {jump,clear};
  };
})();
