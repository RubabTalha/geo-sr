var GeoTIFFIO = (function() {
    'use strict';

    function readGeoTIFF(file) {
        /* 10-second timeout to prevent silent hangs */
        var timeoutId = setTimeout(function() {
            throw new Error('Read timeout after 10s. If your file is compressed (LZW/DEFLATE), ensure pako.js is loaded. If uncompressed, the file may be corrupted.');
        }, 10000);

        return file.arrayBuffer().then(function(buffer) {
            clearTimeout(timeoutId);
            return GeoTIFF.fromArrayBuffer(buffer);
        }).then(function(tiff) {
            return tiff.getImage();
        }).then(function(image) {
            var width = image.getWidth();
            var height = image.getHeight();
            var samplesPerPixel = image.getSamplesPerPixel();
            var bitsPerSample = image.getBitsPerSample();
            var sampleFormat = image.getSampleFormat();
            var origin = image.getOrigin();
            var resolution = image.getResolution();
            var bbox = image.getBoundingBox();
            var geoKeys = null;
            try { geoKeys = image.getGeoKeys(); } catch(e) {}

            var xCoverageKm = Math.abs(bbox[2] - bbox[0]) / 1000;
            var yCoverageKm = Math.abs(bbox[3] - bbox[1]) / 1000;
            var areaKm2 = xCoverageKm * yCoverageKm;

            return image.readRasters().then(function(rasters) {
                var bands = [];
                for (var i = 0; i < rasters.length; i++) {
                    bands.push(new Uint16Array(rasters[i].buffer.slice(rasters[i].byteOffset, rasters[i].byteOffset + rasters[i].byteLength)));
                }
                return {
                    width: width, height: height, bands: bands,
                    samplesPerPixel: samplesPerPixel,
                    bitsPerSample: Array.isArray(bitsPerSample) ? bitsPerSample[0] : bitsPerSample,
                    sampleFormat: Array.isArray(sampleFormat) ? sampleFormat[0] : sampleFormat,
                    origin: origin, resolution: resolution, bbox: bbox,
                    areaKm2: areaKm2, xCoverageKm: xCoverageKm, yCoverageKm: yCoverageKm,
                    geoKeys: geoKeys, epsg: null
                };
            });
        });
    }

    function readTFW(file) {
        return file.text().then(function(text) {
            var lines = text.trim().split('\n').map(function(l) { return parseFloat(l.trim()); });
            if (lines.length < 6) return null;
            return {
                pixelWidth: lines[0], rotationX: lines[1], rotationY: lines[2],
                pixelHeight: lines[3], xOrigin: lines[4], yOrigin: lines[5]
            };
        });
    }

    function generateTFW(origin, yResSign) {
        return '1.0\n0.0\n0.0\n' + yResSign + '\n' + origin[0] + '\n' + origin[1] + '\n';
    }

    function computeOutputDims(inputMeta) {
        var xRes = Math.abs(inputMeta.resolution[0]);
        var yRes = Math.abs(inputMeta.resolution[1]);
        var targetRes = 1.0;
        var scaleX = xRes / targetRes;
        var scaleY = yRes / targetRes;
        var scale = Math.max(scaleX, scaleY);
        var outWidth = Math.round(inputMeta.width * scale);
        var outHeight = Math.round(inputMeta.height * scale);
        return { outWidth: outWidth, outHeight: outHeight, scale: scale, scaleX: scaleX, scaleY: scaleY };
    }

    return {
        readGeoTIFF: readGeoTIFF, readTFW: readTFW,
        generateTFW: generateTFW, computeOutputDims: computeOutputDims
    };
})();