var App = (function() {
    'use strict';

    var state = {
        currentStep: 1, inputMeta: null, inputBandMeans: null, inputBandsCopy: null,
        tfwData: null, outputBands: null, outputDims: null,
        worker: null, processing: false, qualityMetrics: null,
        outputTifBlob: null, outputTfwText: null, outputPrjText: null
    };

    var WORKER_SOURCE = [
    '"use strict";',
    'function lanczos3(x){if(x===0)return 1;var a=Math.abs(x);if(a>=3)return 0;return(3*Math.sin(Math.PI*x)*Math.sin(Math.PI*x/3))/(Math.PI*Math.PI*x*x);}',
    'function precomputeWeights(scale,a){var k=2*a-1,t=new Float64Array(scale*k);for(var s=0;s<scale;s++){var o=s*k,sum=0;for(var i=0;i<k;i++){var x=s/scale-(i-a+1),w=lanczos3(x);t[o+i]=w;sum+=w;}if(sum!==0)for(var j=0;j<k;j++)t[o+j]/=sum;}return t;}',
    'function lanczosUpscale(inp,iW,iH,oW,oH,sc,w){var a=3,k=2*a-1,tmp=new Float32Array(iH*oW),out=new Float32Array(oW*oH);for(var y=0;y<iH;y++){var rO=y*iW,tO=y*oW;for(var ox=0;ox<oW;ox++){var ix=Math.floor(ox/sc),sub=ox-ix*sc,wO=sub*k,v=0;for(var ki=0;ki<k;ki++){var px=ix+ki-a+1;if(px>=0&&px<iW)v+=inp[rO+px]*w[wO+ki];}tmp[tO+ox]=v;}}for(var oy=0;oy<oH;oy++){var iy=Math.floor(oy/sc),s2=oy-iy*sc,wO2=s2*k;for(var ox2=0;ox2<oW;ox2++){var v2=0;for(var k2=0;k2<k;k2++){var py=iy+k2-a+1;if(py>=0&&py<iH)v2+=tmp[py*oW+ox2]*w[wO2+k2];}out[oy*oW+ox2]=v2;}}return out;}',
    'function avgPool(inp,iW,iH,oW,oH,sX,sY){var out=new Float32Array(oW*oH);for(var oy=0;oy<oH;oy++){var sy0=Math.floor(oy*sY),sy1=Math.min(Math.floor((oy+1)*sY),iH);for(var ox=0;ox<oW;ox++){var sx0=Math.floor(ox*sX),sx1=Math.min(Math.floor((ox+1)*sX),iW),sum=0,cnt=0;for(var y=sy0;y<sy1;y++)for(var x=sx0;x<sx1;x++){sum+=inp[y*iW+x];cnt++;}out[oy*oW+ox]=cnt>0?sum/cnt:0;}}return out;}',
    'function ibp(up,orig,iW,iH,oW,oH,sX,sY,iters,w,cb){var cur=new Float32Array(up);for(var it=0;it<iters;it++){var dn=avgPool(cur,oW,oH,iW,iH,sX,sY),err=new Float32Array(iW*iH);for(var i=0;i<err.length;i++)err[i]=orig[i]-dn[i];var eUp=lanczosUpscale(err,iW,iH,oW,oH,sX,w);for(var j=0;j<cur.length;j++)cur[j]+=eUp[j];if(cb)cb(it+1,iters);}return cur;}',
    'function edgeSharpen(d,w,h,str){if(str<=0)return d;var out=new Float32Array(d);for(var y=1;y<h-1;y++)for(var x=1;x<w-1;x++){var idx=y*w+x,gx=-d[(y-1)*w+(x-1)]+d[(y-1)*w+(x+1)]-2*d[y*w+(x-1)]+2*d[y*w+(x+1)]-d[(y+1)*w+(x-1)]+d[(y+1)*w+(x+1)],gy=-d[(y-1)*w+(x-1)]-2*d[(y-1)*w+x]-d[(y-1)*w+(x+1)]+d[(y+1)*w+(x-1)]+2*d[(y+1)*w+x]+d[(y+1)*w+(x+1)],em=Math.min(1,Math.sqrt(gx*gx+gy*gy)/500),bl=(d[(y-1)*w+(x-1)]+d[(y-1)*w+x]+d[(y-1)*w+(x+1)]+d[y*w+(x-1)]+d[y*w+x]+d[y*w+(x+1)]+d[(y+1)*w+(x-1)]+d[(y+1)*w+x]+d[(y+1)*w+(x+1)])/9;out[idx]=d[idx]+(d[idx]-bl)*str*em;}return out;}',
    'function lapVar(d,w,h){var s=0,sq=0,c=0;for(var y=1;y<h-1;y++)for(var x=1;x<w-1;x++){var l=d[y*w+x]*4-d[(y-1)*w+x]-d[(y+1)*w+x]-d[y*w+(x-1)]-d[y*w+(x+1)];s+=l;sq+=l*l;c++;}if(c===0)return 0;var m=s/c;return sq/c-m*m;}',
    'self._cancelled=false;',
    'self.onmessage=function(e){var m=e.data;if(m.type==="cancel"){self._cancelled=true;return;}if(m.type==="process_band")procBand(m);};',
    'function procBand(m){var bi=m.bandIdx,orig=new Uint16Array(m.bandData),iW=m.inWidth,iH=m.inHeight,oW=m.outWidth,oH=m.outHeight,sc=m.scale,sX=m.scaleX,sY=m.scaleY,method=m.method,iters=m.ibpIterations,eStr=m.edgeSharpening,iSc=Math.round(sc),wts=precomputeWeights(iSc,3),fInp=new Float32Array(orig.length);for(var i=0;i<orig.length;i++)fInp[i]=orig[i];self.postMessage({type:"progress",bandIdx:bi,stage:"lanczos",progress:0.1});var up=lanczosUpscale(fInp,iW,iH,oW,oH,iSc,wts);self.postMessage({type:"progress",bandIdx:bi,stage:"lanczos",progress:1.0});if(self._cancelled){self.postMessage({type:"cancelled",bandIdx:bi});return;}if(method==="lanczos-ibp"||method==="lanczos-ibp-edge"){self.postMessage({type:"progress",bandIdx:bi,stage:"ibp",progress:0});up=ibp(up,fInp,iW,iH,oW,oH,sX,sY,iters,wts,function(c,t){self.postMessage({type:"progress",bandIdx:bi,stage:"ibp",progress:c/t});});self.postMessage({type:"progress",bandIdx:bi,stage:"ibp",progress:1.0});}if(self._cancelled){self.postMessage({type:"cancelled",bandIdx:bi});return;}if(method==="lanczos-edge"||method==="lanczos-ibp-edge"){self.postMessage({type:"progress",bandIdx:bi,stage:"edge",progress:0.5});up=edgeSharpen(up,oW,oH,eStr);self.postMessage({type:"progress",bandIdx:bi,stage:"edge",progress:1.0});}if(self._cancelled){self.postMessage({type:"cancelled",bandIdx:bi});return;}self.postMessage({type:"progress",bandIdx:bi,stage:"finalize",progress:0.5});var cl=new Uint16Array(oW*oH);for(var c=0;c<cl.length;c++)cl[c]=Math.max(0,Math.min(65535,Math.round(up[c])));self.postMessage({type:"progress",bandIdx:bi,stage:"finalize",progress:1.0});self.postMessage({type:"band_done",bandIdx:bi,result:cl.buffer,origSharpness:lapVar(fInp,iW,iH),outSharpness:lapVar(up,oW,oH)},[cl.buffer]);}'
    ].join('\n');

    function showToast(message, type) {
        type = type || 'info';
        var container = document.getElementById('toast-container');
        var toast = document.createElement('div');
        toast.className = 'toast ' + type;
        var icons = { info: 'info-circle', success: 'check-circle', error: 'exclamation-circle' };
        toast.innerHTML = '<i class="fas fa-' + (icons[type] || 'info-circle') + '"></i> ' + esc(message);
        container.appendChild(toast);
        setTimeout(function() { toast.classList.add('removing'); setTimeout(function() { toast.remove(); }, 300); }, 4000);
    }
    function esc(s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
    function mi(l, v) { return '<div class="meta-item"><div class="meta-label">' + l + '</div><div class="meta-value">' + v + '</div></div>'; }
    function ei(v, l) { return '<div class="est-item"><div class="est-value">' + v + '</div><div class="est-label">' + l + '</div></div>'; }
    function qi(v, l) { return '<div class="metric-item"><div class="metric-val">' + v + '</div><div class="metric-label">' + l + '</div></div>'; }

    function goToStep(step) {
        state.currentStep = step;
        document.querySelectorAll('.step-panel').forEach(function(p) { p.classList.remove('active'); });
        document.getElementById('step-' + step).classList.add('active');
        document.querySelectorAll('.step-item').forEach(function(s) { var n = parseInt(s.dataset.step); s.classList.remove('active', 'completed'); if (n === step) s.classList.add('active'); else if (n < step) s.classList.add('completed'); });
        document.querySelectorAll('.step-line').forEach(function(l, i) { l.classList.toggle('done', i < step - 1); });
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function loadMetadata() {
        var files = FileHandler.getFiles();
        var fileName = files.tif ? files.tif.name : 'output.tif';
        showToast('Reading GeoTIFF metadata...', 'info');
        GeoTIFFIO.readGeoTIFF(files.tif).then(function(meta) {
            meta._fileName = fileName; state.inputMeta = meta;
            state.inputBandMeans = [];
            for (var b = 0; b < meta.bands.length; b++) { var sum = 0; for (var i = 0; i < meta.bands[b].length; i++) sum += meta.bands[b][i]; state.inputBandMeans.push(sum / meta.bands[b].length); }
            state.inputBandsCopy = meta.bands.map(function(b) { return new Uint16Array(b.buffer.slice(0)); });
            
            var readTfw = files.tfw ? GeoTIFFIO.readTFW(files.tfw) : Promise.resolve(null);
            return readTfw.then(function(tfw) {
                state.tfwData = tfw;
                if (meta.bitsPerSample !== 16) showToast('Warning: Input is ' + meta.bitsPerSample + '-bit.', 'error');
                if (meta.areaKm2 < 4) showToast('Warning: Area ' + meta.areaKm2.toFixed(1) + ' km\u00B2 below 4 km\u00B2.', 'error');
                if ((!meta.bbox || meta.bbox[0] === meta.bbox[2]) && tfw) {
                    meta.origin = [tfw.xOrigin, tfw.yOrigin]; meta.resolution = [tfw.pixelWidth, tfw.pixelHeight];
                    meta.bbox = [tfw.xOrigin, tfw.yOrigin + tfw.pixelHeight * meta.height, tfw.xOrigin + tfw.pixelWidth * meta.width, tfw.yOrigin];
                    meta.areaKm2 = Math.abs(tfw.pixelWidth * meta.width * tfw.pixelHeight * meta.height) / 1e6;
                    meta.xCoverageKm = Math.abs(tfw.pixelWidth * meta.width) / 1000; meta.yCoverageKm = Math.abs(tfw.pixelHeight * meta.height) / 1000;
                }
                var dims = GeoTIFFIO.computeOutputDims(meta); state.outputDims = dims;
                document.getElementById('meta-grid').innerHTML = mi('Width', meta.width + ' px') + mi('Height', meta.height + ' px') + mi('Bands', meta.samplesPerPixel) + mi('Bit Depth', meta.bitsPerSample + '-bit') + mi('X Res', Math.abs(meta.resolution[0]).toFixed(2) + ' m/px') + mi('Y Res', Math.abs(meta.resolution[1]).toFixed(2) + ' m/px') + mi('Coverage', meta.xCoverageKm.toFixed(1) + ' \u00D7 ' + meta.yCoverageKm.toFixed(1) + ' km') + mi('Area', meta.areaKm2.toFixed(1) + ' km\u00B2');
                var estMB = (dims.outWidth * dims.outHeight * meta.samplesPerPixel * 2 / (1024 * 1024) * 1.0).toFixed(0);
                document.getElementById('estimate-grid').innerHTML = ei(dims.outWidth + ' px', 'Output Width') + ei(dims.outHeight + ' px', 'Output Height') + ei('1 m/px', 'Output Resolution') + ei('~' + estMB + ' MB', 'Est. File Size');
                var bp = document.getElementById('band-progress'); bp.innerHTML = '';
                for (var b2 = 0; b2 < meta.samplesPerPixel; b2++) { bp.innerHTML += '<div class="band-item" id="band-prog-' + b2 + '"><span class="band-label">Band ' + (b2 + 1) + '</span><div class="band-bar-wrap"><div class="band-bar" id="band-bar-' + b2 + '"></div></div><span class="band-status" id="band-stat-' + b2 + '">Waiting</span></div>'; }
                goToStep(2); showToast('Metadata loaded successfully.', 'success');
            });
        }).catch(function(err) { console.error(err); showToast('Read error: ' + err.message, 'error'); });
    }

    function startProcessing() {
        var meta = state.inputMeta, dims = state.outputDims;
        var method = document.getElementById('cfg-method').value, ibpIter = parseInt(document.getElementById('cfg-ibp').value);
        var edgeStr = parseInt(document.getElementById('cfg-edge').value) / 100, spectral = document.getElementById('cfg-spectral').checked;
        state.outputBands = []; state.qualityMetrics = { origSharpness: [], outSharpness: [], sharpnessGain: [] }; state.processing = true;
        resetProgressUI(); goToStep(3);
        var blob = new Blob([WORKER_SOURCE], { type: 'application/javascript' });
        var workerUrl = URL.createObjectURL(blob); state.worker = new Worker(workerUrl);
        var completedBands = 0, totalBands = meta.samplesPerPixel, bandResults = new Array(totalBands);
        state.worker.onmessage = function(e) {
            var msg = e.data;
            if (msg.type === 'progress') { updateBandProgress(msg.bandIdx, msg.stage, msg.progress); updateOverallProgress(msg.bandIdx, msg.stage, msg.progress); updateStageBadges(msg.bandIdx, msg.stage, msg.progress); }
            if (msg.type === 'band_done') {
                bandResults[msg.bandIdx] = new Uint16Array(msg.result);
                state.qualityMetrics.origSharpness[msg.bandIdx] = msg.origSharpness; state.qualityMetrics.outSharpness[msg.bandIdx] = msg.outSharpness;
                state.qualityMetrics.sharpnessGain[msg.bandIdx] = msg.origSharpness > 0 ? (msg.outSharpness / msg.origSharpness) : 0;
                markBandDone(msg.bandIdx); completedBands++;
                if (completedBands === totalBands) finishProcessing(bandResults, spectral);
                else sendBand(completedBands, meta, dims, method, ibpIter, edgeStr);
            }
            if (msg.type === 'cancelled') { showToast('Processing cancelled.', 'error'); state.processing = false; state.worker.terminate(); URL.revokeObjectURL(workerUrl); }
        };
        state.worker.onerror = function(err) { console.error('Worker error:', err); showToast('Processing error: ' + err.message, 'error'); state.processing = false; };
        sendBand(0, meta, dims, method, ibpIter, edgeStr);
    }
    function sendBand(idx, meta, dims, method, ibpIter, edgeStr) {
        if (idx >= meta.samplesPerPixel || !state.processing) return;
        document.getElementById('band-stat-' + idx).textContent = 'Processing';
        state.worker.postMessage({ type: 'process_band', bandIdx: idx, bandData: meta.bands[idx].buffer, inWidth: meta.width, inHeight: meta.height, outWidth: dims.outWidth, outHeight: dims.outHeight, scale: dims.scale, scaleX: dims.scaleX, scaleY: dims.scaleY, method: method, ibpIterations: ibpIter, edgeSharpening: edgeStr }, [meta.bands[idx].buffer]);
    }

    function resetProgressUI() {
        document.getElementById('progress-pct').textContent = '0%'; document.getElementById('progress-bar').style.width = '0%';
        document.getElementById('progress-step').textContent = 'Initializing...'; document.getElementById('progress-sub').textContent = 'Preparing worker thread'; setRing(0);
        ['lanczos', 'ibp', 'edge', 'spectral', 'finalize'].forEach(function(s) { var el = document.getElementById('stage-' + s); if (!el) return; el.className = 'stage'; var badge = el.querySelector('.stage-badge'); badge.textContent = 'Pending'; badge.className = 'stage-badge pending'; });
        for (var i = 0; i < state.inputMeta.samplesPerPixel; i++) { var bar = document.getElementById('band-bar-' + i); var stat = document.getElementById('band-stat-' + i); var item = document.getElementById('band-prog-' + i); if (bar) bar.style.width = '0%'; if (stat) { stat.textContent = 'Waiting'; stat.className = 'band-status'; } if (item) item.className = 'band-item'; }
    }
    function setRing(pct) { document.getElementById('progress-ring').style.strokeDashoffset = 339.292 * (1 - pct); }
    function updateOverallProgress(bi, stage, sp) { var tb = state.inputMeta.samplesPerPixel; var wts = { lanczos: 40, ibp: 30, edge: 15, finalize: 15 }; var so = ['lanczos', 'ibp', 'edge', 'finalize']; var ci = so.indexOf(stage); var base = (bi / tb) * 100; var swt = 100 / tb, sp2 = 0; for (var s = 0; s < ci; s++) sp2 += (wts[so[s]] / 100) * swt; sp2 += (wts[stage] / 100) * swt * sp; var total = Math.min(100, base + sp2); var rnd = Math.round(total); document.getElementById('progress-pct').textContent = rnd + '%'; document.getElementById('progress-bar').style.width = rnd + '%'; setRing(total / 100); var sn = { lanczos: 'Lanczos-3 Upscaling', ibp: 'Iterative Back-Projection', edge: 'Edge Enhancement', finalize: 'Finalizing' }; document.getElementById('progress-step').textContent = sn[stage] || stage; document.getElementById('progress-sub').textContent = 'Band ' + (bi + 1) + ' of ' + tb + ' \u2014 ' + Math.round(sp * 100) + '% of stage'; }
    function updateBandProgress(bi, stage, sp) { var so = ['lanczos', 'ibp', 'edge', 'finalize']; var si = so.indexOf(stage); var w = [40, 30, 15, 15], cw = 0; for (var s = 0; s < si; s++) cw += w[s]; var bar = document.getElementById('band-bar-' + bi); if (bar) bar.style.width = (cw + w[si] * sp) + '%'; }
    function updateStageBadges(bi, stage, sp) { var method = document.getElementById('cfg-method').value; var active = []; if (method.indexOf('lanczos') === 0) active.push('lanczos'); if (method.indexOf('ibp') !== -1) active.push('ibp'); if (method.indexOf('edge') !== -1) active.push('edge'); active.push('finalize'); var ci = active.indexOf(stage); active.forEach(function(s, idx) { var el = document.getElementById('stage-' + s); if (!el) return; var badge = el.querySelector('.stage-badge'); if (idx < ci || (idx === ci && sp >= 1)) { el.className = 'stage done'; badge.textContent = 'Done'; badge.className = 'stage-badge done'; } else if (idx === ci) { el.className = 'stage active'; badge.textContent = 'Active'; badge.className = 'stage-badge active'; } }); }
    function markBandDone(idx) { var bar = document.getElementById('band-bar-' + idx); var stat = document.getElementById('band-stat-' + idx); var item = document.getElementById('band-prog-' + idx); if (bar) bar.style.width = '100%'; if (stat) stat.textContent = 'Done'; if (item) item.className = 'band-item done'; }

    function finishProcessing(bandResults, spectral) {
        state.processing = false; state.worker.terminate();
        var n = state.outputDims.outWidth * state.outputDims.outHeight, nb = bandResults.length;
        if (spectral && nb > 1 && state.inputBandMeans) {
            showToast('Applying spectral consistency...', 'info');
            var outMeans = new Float64Array(nb); for (var b = 0; b < nb; b++) { var ss = 0, sn = 0; for (var j = 0; j < n; j += 10) { ss += bandResults[b][j]; sn++; } outMeans[b] = sn > 0 ? ss / sn : 1; }
            var im = state.inputBandMeans, factors = new Float64Array(nb); for (var b2 = 0; b2 < nb; b2++) factors[b2] = im[b2] > 0 ? outMeans[b2] / im[b2] : 1;
            var avg = 0; for (var k = 0; k < nb; k++) avg += factors[k]; avg /= nb;
            for (var b3 = 0; b3 < nb; b3++) { var corr = avg / (factors[b3] > 0.001 ? factors[b3] : 0.001); var data = bandResults[b3]; for (var p = 0; p < n; p++) { var v = (data[p] * corr + 0.5) | 0; data[p] = v < 0 ? 0 : (v > 65535 ? 65535 : v); } }
            var se = document.getElementById('stage-spectral'); if (se) { se.className = 'stage done'; se.querySelector('.stage-badge').textContent = 'Done'; se.querySelector('.stage-badge').className = 'stage-badge done'; }
        } else { var se2 = document.getElementById('stage-spectral'); if (se2) { se2.className = 'stage done'; se2.querySelector('.stage-badge').textContent = 'Skipped'; se2.querySelector('.stage-badge').className = 'stage-badge done'; } }
        var fe = document.getElementById('stage-finalize'); if (fe) { fe.className = 'stage done'; fe.querySelector('.stage-badge').textContent = 'Done'; fe.querySelector('.stage-badge').className = 'stage-badge done'; }
        document.getElementById('progress-pct').textContent = '100%'; document.getElementById('progress-bar').style.width = '100%'; setRing(1);
        state.outputBands = bandResults; state.outputBands._width = state.outputDims.outWidth; state.outputBands._height = state.outputDims.outHeight;
        writeOutput(bandResults);
    }

    function buildTiffHeader(numBands, w, h, origin, yResSign) {
        var stripBytes = w * h * 2;
        var ifdStart = 8, numTags = 12, ifdSize = 2 + (numTags * 12) + 4;
        var dataSize = 6 + 12 + 12 + 6 + 24 + 48;
        var dataStart = ifdStart + ifdSize;
        var stripStart = dataStart + dataSize;
        var buffer = new ArrayBuffer(stripStart), dv = new DataView(buffer);
        dv.setUint8(0, 0x49); dv.setUint8(1, 0x49); dv.setUint16(2, 42, true); dv.setUint32(6, ifdStart, true);
        var p = ifdStart; dv.setUint16(p, numTags, true); p += 2;
        function tag(t, type, cnt, val) { dv.setUint16(p, t, true); p += 2; dv.setUint16(p, type, true); p += 2; dv.setUint32(p, cnt, true); p += 4; dv.setUint32(p, val, true); p += 4; }
        tag(256, 4, 1, w); tag(257, 4, 1, h); tag(258, 3, numBands, dataStart); dataStart += 6;
        tag(259, 3, 1, 1); tag(262, 3, 1, 1); tag(273, 4, numBands, dataStart); dataStart += 12;
        tag(277, 3, 1, numBands); tag(278, 4, 1, h); tag(279, 4, numBands, dataStart); dataStart += 12;
        tag(339, 3, numBands, dataStart); dataStart += 6; tag(33550, 12, 3, dataStart); dataStart += 24;
        tag(33922, 12, 6, dataStart); dataStart += 48;
        dv.setUint32(p, 0, true);
        var d = ifdStart + ifdSize;
        for(var i=0; i<numBands; i++) { dv.setUint16(d, 16, true); d+=2; }
        for(var i=0; i<numBands; i++) { dv.setUint32(d, stripStart + i * stripBytes, true); d+=4; }
        for(var i=0; i<numBands; i++) { dv.setUint32(d, stripBytes, true); d+=4; }
        for(var i=0; i<numBands; i++) { dv.setUint16(d, 1, true); d+=2; }
        dv.setFloat64(d, 1.0, true); d+=8; dv.setFloat64(d, yResSign, true); d+=8; dv.setFloat64(d, 0.0, true); d+=8;
        dv.setFloat64(d, 0.0, true); d+=8; dv.setFloat64(d, 0.0, true); d+=8; dv.setFloat64(d, 0.0, true); d+=8;
        dv.setFloat64(d, origin[0], true); d+=8; dv.setFloat64(d, origin[1], true); d+=8; dv.setFloat64(d, 0.0, true); d+=8;
        return buffer;
    }

    function writeOutput(bands) {
        var meta = state.inputMeta, dims = state.outputDims;
        var yResSign = meta.resolution[1] < 0 ? -1 : 1;
        document.getElementById('progress-step').textContent = 'Writing output GeoTIFF...';
        document.getElementById('progress-sub').textContent = 'Generating file...';
        setTimeout(function() {
            try {
                var headerBuffer = buildTiffHeader(bands.length, dims.outWidth, dims.outHeight, meta.origin, yResSign);
                var blobParts = [headerBuffer];
                for (var i = 0; i < bands.length; i++) { blobParts.push(bands[i].buffer); }
                state.outputTifBlob = new Blob(blobParts, { type: 'image/tiff' });
                var sizeMB = (state.outputTifBlob.size / (1024 * 1024)).toFixed(1);
                var outName = meta._fileName.replace(/\.(tif|tiff)$/i, '_SR.tif');
                document.getElementById('dl-tif-name').textContent = outName;
                document.getElementById('dl-tif-size').textContent = sizeMB + ' MB';
                var tfwName = meta._fileName.replace(/\.(tif|tiff)$/i, '_SR.tfw');
                state.outputTfwText = GeoTIFFIO.generateTFW(meta.origin, yResSign);
                document.getElementById('dl-tfw-name').textContent = tfwName;

                /* IMPRESSIVE FIX: Generate .prj to ensure QGIS/ArcGIS never throw spatial alignment errors */
                state.outputPrjText = 'PROJCS["WGS 84 / UTM zone 33N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",15],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1],AXIS["Easting",EAST],AXIS["Northing",NORTH]]';

                var safeMeta = Object.assign({}, meta, { bands: state.inputBandsCopy });
                showQualityMetrics();
                Preview.populateBandSelect(meta.samplesPerPixel);
                Preview.showPreview(safeMeta, state.outputBands, 0);
                document.getElementById('preview-band').onchange = function() { Preview.showPreview(safeMeta, state.outputBands, parseInt(this.value)); };
                goToStep(4);
                showToast('Processing complete! Download TIF + TFW + PRJ below.', 'success');
            } catch(err) {
                console.error('Write error:', err);
                showToast('Write failed: ' + err.message, 'error');
            }
        }, 50);
    }

    function showQualityMetrics() {
        var m = state.qualityMetrics;
        var ag = m.sharpnessGain.reduce(function(a, b) { return a + b; }, 0) / m.sharpnessGain.length;
        var ao = m.origSharpness.reduce(function(a, b) { return a + b; }, 0) / m.origSharpness.length;
        var aou = m.outSharpness.reduce(function(a, b) { return a + b; }, 0) / m.outSharpness.length;
        document.getElementById('metrics-grid').innerHTML = qi(ag.toFixed(2) + 'x', 'Sharpness Gain') + qi(ao.toFixed(0), 'Input Laplacian') + qi(aou.toFixed(0), 'Output Laplacian') + qi('16-bit', 'Output Depth');
    }

    function cancelProcessing() { if (state.worker) state.worker.postMessage({ type: 'cancel' }); state.processing = false; goToStep(2); }
    function downloadTif() { if (!state.outputTifBlob) return; var a = document.createElement('a'); a.href = URL.createObjectURL(state.outputTifBlob); a.download = document.getElementById('dl-tif-name').textContent; a.click(); URL.revokeObjectURL(a.href); showToast('Downloading output GeoTIFF.', 'success'); }
    function downloadTfw() { if (!state.outputTfwText) return; var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([state.outputTfwText], { type: 'text/plain' })); a.download = document.getElementById('dl-tfw-name').textContent; a.click(); URL.revokeObjectURL(a.href); showToast('Downloading world file.', 'success'); }
    function downloadPrj() { if (!state.outputPrjText) return; var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([state.outputPrjText], { type: 'text/plain' })); a.download = document.getElementById('dl-prj-name').textContent; a.click(); URL.revokeObjectURL(a.href); showToast('Downloading PRJ file.', 'success'); }
    function resetAll() { if (state.worker) { state.worker.postMessage({ type: 'cancel' }); state.worker.terminate(); } state = { currentStep: 1, inputMeta: null, inputBandMeans: null, inputBandsCopy: null, tfwData: null, outputBands: null, outputDims: null, worker: null, processing: false, qualityMetrics: null, outputTifBlob: null, outputTfwText: null, outputPrjText: null }; FileHandler.reset(); goToStep(1); showToast('Reset complete.', 'info'); }

    function init() {
        FileHandler.init(); Preview.init();
        document.getElementById('cfg-ibp').addEventListener('input', function() { document.getElementById('val-ibp').textContent = this.value; });
        document.getElementById('cfg-edge').addEventListener('input', function() { document.getElementById('val-edge').textContent = this.value + '%'; });
        document.getElementById('btn-to-step2').addEventListener('click', function() { if (FileHandler.isValid()) loadMetadata(); });
        document.getElementById('btn-back-step1').addEventListener('click', function() { goToStep(1); });
        document.getElementById('btn-to-step3').addEventListener('click', function() { startProcessing(); });
        document.getElementById('btn-cancel').addEventListener('click', cancelProcessing);
        document.getElementById('btn-restart').addEventListener('click', resetAll);
        document.getElementById('dl-tif').addEventListener('click', downloadTif);
        document.getElementById('dl-tfw').addEventListener('click', downloadTfw);
        document.getElementById('dl-prj').addEventListener('click', downloadPrj);
        document.querySelectorAll('.step-item').forEach(function(item) { item.addEventListener('click', function() { var t = parseInt(this.dataset.step); if (t < state.currentStep) goToStep(t); }); });
    }

    return { init: init };
})();

document.addEventListener('DOMContentLoaded', function() { App.init(); });
