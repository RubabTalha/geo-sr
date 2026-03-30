var FileHandler = (function() {
    'use strict';

    var files = { tif: null, ovr: null, auxxml: null, tfw: null };
    var validationState = { valid: false, messages: [] };

    function initDragDrop(dropZone, inputEl, key) {
        dropZone.addEventListener('dragover', function(e) {
            e.preventDefault(); e.stopPropagation();
            dropZone.classList.add('drag-over');
        });
        dropZone.addEventListener('dragleave', function(e) {
            e.preventDefault(); e.stopPropagation();
            dropZone.classList.remove('drag-over');
        });
        dropZone.addEventListener('drop', function(e) {
            e.preventDefault(); e.stopPropagation();
            dropZone.classList.remove('drag-over');
            if (e.dataTransfer.files.length > 0) {
                handleFile(e.dataTransfer.files[0], key);
                var dt = new DataTransfer();
                dt.items.add(e.dataTransfer.files[0]);
                inputEl.files = dt.files;
            }
        });
        inputEl.addEventListener('change', function() {
            if (inputEl.files.length > 0) handleFile(inputEl.files[0], key);
        });
    }

    function handleFile(file, key) {
        files[key] = file;
        updateUI(key);
        if (key === 'tif') validateTif();
    }

    function updateUI(key) {
        var statusMap = { ovr: 'status-ovr', auxxml: 'status-auxxml', tfw: 'status-tfw' };
        if (statusMap[key]) {
            var el = document.getElementById(statusMap[key]);
            el.textContent = files[key].name;
            el.classList.add('loaded');
        }
        if (key === 'tif' && files.tif) {
            var info = document.getElementById('tif-info');
            var sizeMB = (files.tif.size / (1024 * 1024)).toFixed(2);
            info.innerHTML = '<span class="file-name">' + escapeHtml(files.tif.name) + '</span><br>' + sizeMB + ' MB';
        }
    }

    function validateTif() {
        validationState.messages = [];
        var f = files.tif;
        if (!f) { validationState.valid = false; renderValidation(); return; }
        var ext = f.name.toLowerCase();
        if (!ext.endsWith('.tif') && !ext.endsWith('.tiff')) {
            validationState.messages.push({ type: 'error', text: 'File must be a .tif or .tiff' });
        }
        if (f.size < 80 * 1024) {
            validationState.messages.push({ type: 'warn', text: 'File is very small — may be below 4 km\u00B2 minimum coverage' });
        }
        if (validationState.messages.filter(function(m) { return m.type === 'error'; }).length === 0) {
            validationState.messages.push({ type: 'success', text: 'File accepted. GeoTIFF metadata will be verified on next step.' });
            validationState.valid = true;
        } else {
            validationState.valid = false;
        }
        renderValidation();
        document.getElementById('btn-to-step2').disabled = !validationState.valid;
    }

    function renderValidation() {
        var area = document.getElementById('validation-area');
        area.innerHTML = validationState.messages.map(function(m) {
            var icon = m.type === 'error' ? 'exclamation-circle' : m.type === 'warn' ? 'exclamation-triangle' : 'check-circle';
            return '<div class="validation-msg ' + m.type + '"><i class="fas fa-' + icon + '"></i> ' + escapeHtml(m.text) + '</div>';
        }).join('');
    }

    function escapeHtml(str) {
        var div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    function reset() {
        files = { tif: null, ovr: null, auxxml: null, tfw: null };
        validationState = { valid: false, messages: [] };
        renderValidation();
        document.getElementById('tif-info').innerHTML = '';
        document.getElementById('btn-to-step2').disabled = true;
        ['status-ovr', 'status-auxxml', 'status-tfw'].forEach(function(id) {
            var el = document.getElementById(id);
            el.textContent = 'Optional';
            el.classList.remove('loaded');
        });
    }

    return {
        init: function() {
            initDragDrop(document.getElementById('drop-zone-tif'), document.getElementById('input-tif'), 'tif');
            initDragDrop(document.getElementById('slot-ovr'), document.getElementById('input-ovr'), 'ovr');
            initDragDrop(document.getElementById('slot-auxxml'), document.getElementById('input-auxxml'), 'auxxml');
            initDragDrop(document.getElementById('slot-tfw'), document.getElementById('input-tfw'), 'tfw');
        },
        getFiles: function() { return files; },
        isValid: function() { return validationState.valid; },
        reset: reset
    };
})();