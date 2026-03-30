var Preview = (function() {
    'use strict';

    var canvasBefore = null;
    var canvasAfter = null;
    var currentView = 'compare';
    var sliderPos = 0.5;
    var isDragging = false;

    function init() {
        canvasBefore = document.getElementById('canvas-before');
        canvasAfter = document.getElementById('canvas-after');

        var wrap = document.getElementById('preview-wrap');
        wrap.addEventListener('mousedown', startDrag);
        wrap.addEventListener('touchstart', startDrag, { passive: false });
        document.addEventListener('mousemove', onDrag);
        document.addEventListener('touchmove', onDrag, { passive: false });
        document.addEventListener('mouseup', stopDrag);
        document.addEventListener('touchend', stopDrag);

        document.querySelectorAll('.preview-tab').forEach(function(tab) {
            tab.addEventListener('click', function() {
                document.querySelectorAll('.preview-tab').forEach(function(t) { t.classList.remove('active'); });
                tab.classList.add('active');
                currentView = tab.dataset.view;
                updateView();
            });
        });
    }

    function startDrag(e) {
        if (currentView !== 'compare') return;
        isDragging = true; onDrag(e); e.preventDefault();
    }
    function onDrag(e) {
        if (!isDragging) return;
        var wrap = document.getElementById('preview-wrap');
        var rect = wrap.getBoundingClientRect();
        var clientX = e.touches ? e.touches[0].clientX : e.clientX;
        sliderPos = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        updateView();
    }
    function stopDrag() { isDragging = false; }

    function updateView() {
        var slider = document.getElementById('compare-slider');
        var labels = document.querySelectorAll('.preview-label');
        if (currentView === 'before') {
            canvasBefore.style.clipPath = 'none';
            canvasBefore.style.opacity = '1';
            canvasAfter.style.opacity = '0';
            slider.style.display = 'none';
            labels.forEach(function(l) { l.style.display = 'none'; });
        } else if (currentView === 'after') {
            canvasBefore.style.opacity = '0';
            canvasAfter.style.opacity = '1';
            slider.style.display = 'none';
            labels.forEach(function(l) { l.style.display = 'none'; });
        } else {
            canvasBefore.style.clipPath = 'inset(0 ' + ((1 - sliderPos) * 100) + '% 0 0)';
            canvasBefore.style.opacity = '1';
            canvasAfter.style.opacity = '1';
            slider.style.display = 'block';
            slider.style.left = (sliderPos * 100) + '%';
            labels.forEach(function(l) { l.style.display = 'block'; });
        }
    }

    function renderBand(canvas, data, width, height) {
        canvas.width = width; canvas.height = height;
        var ctx = canvas.getContext('2d');
        var imgData = ctx.createImageData(width, height);
        var pixels = imgData.data;
        var sorted = new Uint16Array(data).sort();
        var lo = sorted[Math.floor(sorted.length * 0.02)];
        var hi = sorted[Math.floor(sorted.length * 0.98)];
        var range = Math.max(1, hi - lo);
        for (var i = 0; i < data.length; i++) {
            var val = Math.max(0, Math.min(255, Math.round(((data[i] - lo) / range) * 255)));
            var p = i * 4;
            pixels[p] = val; pixels[p + 1] = val; pixels[p + 2] = val; pixels[p + 3] = 255;
        }
        ctx.putImageData(imgData, 0, 0);
    }

    function subsample(data, inW, inH, outW, outH) {
        var out = new Uint16Array(outW * outH);
        var sx = inW / outW; var sy = inH / outH;
        for (var y = 0; y < outH; y++) {
            for (var x = 0; x < outW; x++) {
                var ix = Math.min(Math.floor(x * sx), inW - 1);
                var iy = Math.min(Math.floor(y * sy), inH - 1);
                out[y * outW + x] = data[iy * inW + ix];
            }
        }
        return out;
    }

    function showPreview(inputMeta, outputBands, bandIndex) {
        var inBand = inputMeta.bands[bandIndex];
        var outBand = outputBands[bandIndex];
        var maxDisplay = 1200;
        var inScale = Math.min(1, maxDisplay / Math.max(inputMeta.width, inputMeta.height));
        var outScale = Math.min(1, maxDisplay / Math.max(outputBands._width, outputBands._height));

        if (inScale < 1) {
            var sw = Math.round(inputMeta.width * inScale);
            var sh = Math.round(inputMeta.height * inScale);
            renderBand(canvasBefore, subsample(inBand, inputMeta.width, inputMeta.height, sw, sh), sw, sh);
        } else {
            renderBand(canvasBefore, inBand, inputMeta.width, inputMeta.height);
        }
        if (outScale < 1) {
            var ow = Math.round(outputBands._width * outScale);
            var oh = Math.round(outputBands._height * outScale);
            renderBand(canvasAfter, subsample(outBand, outputBands._width, outputBands._height, ow, oh), ow, oh);
        } else {
            renderBand(canvasAfter, outBand, outputBands._width, outputBands._height);
        }
        updateView();
    }

    function populateBandSelect(numBands) {
        var sel = document.getElementById('preview-band');
        sel.innerHTML = '';
        for (var i = 0; i < numBands; i++) {
            var opt = document.createElement('option');
            opt.value = i; opt.textContent = 'Band ' + (i + 1);
            sel.appendChild(opt);
        }
    }

    return { init: init, renderBand: renderBand, showPreview: showPreview, populateBandSelect: populateBandSelect };
})();