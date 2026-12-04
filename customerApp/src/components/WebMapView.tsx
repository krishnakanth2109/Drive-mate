import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { View, StyleSheet, Platform, TouchableOpacity, Text } from 'react-native';
import { WebView } from 'react-native-webview';
import { LEAFLET_CSS, LEAFLET_JS } from './leafletAssets';
import { BASE_URL } from '../services/api';

interface WebViewHandle {
  injectJavaScript: (script: string) => void;
}

const NativeWebView = WebView as unknown as React.ForwardRefExoticComponent<
  React.ComponentProps<typeof WebView> & React.RefAttributes<WebViewHandle>
>;

export interface Coord {
  latitude: number;
  longitude: number;
}

export interface RoutePoint {
  latitude: number;
  longitude: number;
}

export interface Driver {
  lat: number;
  lng: number;
  heading?: number;
  vehicleType?: string;
}

interface Props {
  center: Coord;
  googleMapsKey?: string | null;
  zoom?: number;
  markers?: { coord: Coord; color: string; label: string }[];
  routeCoords?: RoutePoint[];
  driverLocation?: Coord | null;
  nearbyDrivers?: { [id: string]: Driver };
  onRegionChange?: (lat: number, lng: number) => void;
  isPinPicking?: boolean;
  showTraffic?: boolean;
  surgeMultiplier?: number;
  style?: any;
}

export default function WebMapView({
  center,
  googleMapsKey,
  zoom = 15,
  markers = [],
  routeCoords = [],
  driverLocation,
  nearbyDrivers = {},
  onRegionChange,
  isPinPicking = false,
  showTraffic = true,
  surgeMultiplier = 1.0,
  style,
}: Props) {
  const validGoogleKey =
    typeof googleMapsKey === 'string' &&
    googleMapsKey.trim().length > 0 &&
    !googleMapsKey.includes('[object')
      ? googleMapsKey.trim()
      : null;

  const [useFallbackMap, setUseFallbackMap] = useState(!validGoogleKey);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number } | null>(null);
  const [remountNonce, setRemountNonce] = useState(0);
  const [webViewError, setWebViewError] = useState(false);
  const webViewRef = useRef<WebViewHandle>(null);
  const iframeRef = useRef<any>(null);

  useEffect(() => {
    setUseFallbackMap(!validGoogleKey);
  }, [validGoogleKey]);

  const safeLat = Number.isFinite(Number(center?.latitude)) ? Number(center.latitude) : 17.385;
  const safeLng = Number.isFinite(Number(center?.longitude)) ? Number(center.longitude) : 78.4867;
  const usingGoogle = !useFallbackMap && !!validGoogleKey;
  const providerKey = usingGoogle ? `google-${validGoogleKey}` : 'leaflet';

  const mapState = useMemo(
    () => ({
      lat: safeLat,
      lng: safeLng,
      zoom,
      markers,
      routeCoords,
      driverLocation: driverLocation || null,
      nearbyDrivers,
      isPinPicking,
      showTraffic,
      surgeMultiplier,
    }),
    [safeLat, safeLng, zoom, markers, routeCoords, driverLocation, nearbyDrivers, isPinPicking, showTraffic, surgeMultiplier]
  );

  const latestStateRef = useRef(mapState);
  latestStateRef.current = mapState;
  const initialStateRef = useRef(mapState);
  if (Platform.OS === 'web') {
    initialStateRef.current = mapState;
  }

  const pushMapState = useCallback((state: typeof mapState) => {
    const serialized = JSON.stringify(state);
    if (Platform.OS === 'web') {
      try {
        iframeRef.current?.contentWindow?.postMessage(
          JSON.stringify({ type: 'UPDATE_MAP_STATE', state }),
          '*'
        );
      } catch {}
      return;
    }
    webViewRef.current?.injectJavaScript(
      `window.updateMapState && window.updateMapState(${serialized}); true;`
    );
  }, []);

  useEffect(() => {
    pushMapState(mapState);
  }, [mapState, pushMapState]);

  const initialJson = JSON.stringify(initialStateRef.current).replace(/</g, '\\u003c');

  const googleMapsHtml = useMemo(
    () => `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no"/>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    html, body, #map { width:100%; height:100%; min-height:100vh; background:#FFFDF9; }
    .pin-center { position:absolute; top:50%; left:50%; transform:translate(-50%,-100%); font-size:36px; z-index:9999; pointer-events:none; display:none; }
  </style>
</head>
<body>
<div id="map"></div>
<div id="pinCenter" class="pin-center">📍</div>
<script>
  let map = null;
  let overlays = [];
  let trafficLayer = null;
  let pinIdleListener = null;
  let suppressPin = false;
  let pendingState = ${initialJson};
  const vehicleEmoji = { bike:'🏍️', scooty:'🛵', auto:'🛺', car:'🚗' };

  function postToParent(payload) {
    const msg = JSON.stringify(payload);
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(msg);
    else if (window.parent && window.parent !== window) window.parent.postMessage(msg, '*');
  }
  function notifyFallback() { postToParent({ type: 'GM_AUTH_FAILURE' }); }
  window.gm_authFailure = notifyFallback;
  setTimeout(function() { if (!window.google || !window.google.maps) notifyFallback(); }, 3500);

  function clearOverlays() {
    overlays.forEach(function(item) { try { item.setMap(null); } catch(e) {} });
    overlays = [];
  }

  window.updateMapState = function(st) {
    if (!st) return;
    pendingState = st;
    var pinEl = document.getElementById('pinCenter');
    if (pinEl) pinEl.style.display = st.isPinPicking ? 'block' : 'none';
    if (!map || !window.google || !window.google.maps) return;

    clearOverlays();
    var center = { lat: Number(st.lat) || 17.385, lng: Number(st.lng) || 78.4867 };

    overlays.push(new google.maps.Marker({
      position: center,
      map: map,
      icon: { path: google.maps.SymbolPath.CIRCLE, scale: 9, fillColor: '#F97316', fillOpacity: 1, strokeColor: 'white', strokeWeight: 2.5 },
      title: 'Current Location',
    }));

    var markersData = Array.isArray(st.markers) ? st.markers : [];
    markersData.forEach(function(m) {
      overlays.push(new google.maps.Marker({
        position: { lat: m.coord.latitude, lng: m.coord.longitude },
        map: map,
        label: { text: m.label, color: 'white', fontWeight: 'bold', fontSize: '11px' },
        icon: { path: google.maps.SymbolPath.CIRCLE, scale: 14, fillColor: m.color, fillOpacity: 1, strokeColor: 'white', strokeWeight: 2 },
      }));
    });

    if (st.showTraffic && google.maps.TrafficLayer) {
      if (!trafficLayer) trafficLayer = new google.maps.TrafficLayer();
      trafficLayer.setMap(map);
    } else if (trafficLayer) {
      trafficLayer.setMap(null);
    }

    if ((st.surgeMultiplier || 1) > 1.04) {
      overlays.push(new google.maps.Circle({
        strokeColor: '#F97316', strokeOpacity: 0.35, strokeWeight: 1.5,
        fillColor: '#F97316', fillOpacity: 0.08, map: map, center: center, radius: 900,
      }));
    }

    var route = Array.isArray(st.routeCoords) ? st.routeCoords : [];
    suppressPin = true;
    if (route.length > 1) {
      overlays.push(new google.maps.Polyline({
        path: route.map(function(p) { return { lat: p.latitude, lng: p.longitude }; }),
        geodesic: true, strokeColor: '#F97316', strokeOpacity: 0.95, strokeWeight: 6, map: map,
      }));
      var rb = new google.maps.LatLngBounds();
      route.forEach(function(p) { rb.extend({ lat: p.latitude, lng: p.longitude }); });
      map.fitBounds(rb, { top: 120, right: 40, bottom: 340, left: 40 });
    } else if (markersData.length >= 2 && !st.isPinPicking) {
      var mb = new google.maps.LatLngBounds();
      markersData.forEach(function(m) { mb.extend({ lat: m.coord.latitude, lng: m.coord.longitude }); });
      map.fitBounds(mb, { top: 120, right: 40, bottom: 340, left: 40 });
    } else if (markersData.length === 1 && !st.isPinPicking) {
      map.setCenter({ lat: markersData[0].coord.latitude, lng: markersData[0].coord.longitude });
      map.setZoom(16);
    } else if (!st.isPinPicking) {
      map.setCenter(center);
      map.setZoom(st.zoom || 15);
    }
    setTimeout(function() { suppressPin = false; }, 350);

    if (st.driverLocation) {
      overlays.push(new google.maps.Marker({
        position: { lat: st.driverLocation.latitude, lng: st.driverLocation.longitude },
        map: map,
        label: { text: '🏍️', fontSize: '24px' },
        icon: { path: google.maps.SymbolPath.CIRCLE, scale: 0, fillOpacity: 0, strokeOpacity: 0 },
      }));
    }

    var nearby = st.nearbyDrivers || {};
    Object.values(nearby).forEach(function(d) {
      var emoji = vehicleEmoji[d.vehicleType] || '🏍️';
      overlays.push(new google.maps.Marker({
        position: { lat: d.lat, lng: d.lng },
        map: map,
        label: { text: emoji, fontSize: '20px' },
        icon: { path: google.maps.SymbolPath.CIRCLE, scale: 0, fillOpacity: 0, strokeOpacity: 0 },
      }));
    });
  };

  function initMap() {
    var initCenter = { lat: Number(pendingState.lat) || 17.385, lng: Number(pendingState.lng) || 78.4867 };
    map = new google.maps.Map(document.getElementById('map'), {
      center: initCenter,
      zoom: pendingState.zoom || 15,
      disableDefaultUI: false,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      gestureHandling: 'greedy',
    });
    pinIdleListener = map.addListener('idle', function() {
      if (suppressPin || !pendingState || !pendingState.isPinPicking) return;
      var c = map.getCenter();
      postToParent({ type: 'PIN', lat: c.lat(), lng: c.lng() });
    });
    window.updateMapState(pendingState);
    postToParent({ type: 'MAP_READY' });
  }

  window.addEventListener('message', function(ev) {
    try {
      var d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
      if (d && d.type === 'UPDATE_MAP_STATE') window.updateMapState(d.state);
    } catch(e) {}
  });
</script>
<script async defer
  src="https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(validGoogleKey || '')}&callback=initMap"
  onerror="notifyFallback()">
</script>
</body>
</html>`,
    [validGoogleKey]
  );

  const normalizedTileBase = String(BASE_URL || '').replace(/\/+$/, '');

  const fallbackHtml = useMemo(
    () => `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no"/>
  <style>
    ${LEAFLET_CSS}
    * { margin:0; padding:0; box-sizing:border-box; }
    html, body, #map { width:100%; height:100%; min-height:100vh; background:#eef2f6; overflow:hidden; }
    .pin-center { position:absolute; top:50%; left:50%; transform:translate(-50%,-100%); font-size:36px; z-index:9999; pointer-events:none; display:none; }
    .marker-label { border-radius:6px; padding:3px 8px; font-size:11px; font-weight:800; white-space:nowrap; box-shadow:0 2px 8px rgba(0,0,0,0.3); }
    .from-label { background:#16A34A; color:white; }
    .to-label { background:#F97316; color:white; }
    .map-status { display:flex; align-items:center; justify-content:center; height:100%; font-family:sans-serif; color:#64748b; font-size:13px; font-weight:600; }
  </style>
</head>
<body>
<div id="map"><div class="map-status">Initializing live map...</div></div>
<div id="pinCenter" class="pin-center">📍</div>
<script>${LEAFLET_JS}</script>
<script>
  let map = null;
  let dynamicLayer = null;
  let suppressPin = false;
  let lastViewSig = '';
  let pendingState = ${initialJson};
  const backendTileBase = ${JSON.stringify(normalizedTileBase)};
  const vehicleEmoji = { bike:'🏍️', scooty:'🛵', auto:'🛺', car:'🚗' };

  function postToParent(payload) {
    const msg = JSON.stringify(payload);
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(msg);
    else if (window.parent && window.parent !== window) window.parent.postMessage(msg, '*');
  }

  function createGridFallbackLayer() {
    var Grid = L.GridLayer.extend({
      createTile: function(coords) {
        var tile = document.createElement('canvas');
        var size = this.getTileSize();
        tile.width = size.x;
        tile.height = size.y;
        var ctx = tile.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#f1f5f9';
          ctx.fillRect(0, 0, size.x, size.y);
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 1;
          for (var i = 0; i <= size.x; i += 64) {
            ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size.y); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size.x, i); ctx.stroke();
          }
          ctx.strokeStyle = '#dbe4ef';
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(0, (coords.x * 37) % size.y); ctx.lineTo(size.x, (coords.y * 53) % size.y); ctx.stroke();
        }
        return tile;
      }
    });
    return new Grid({ zIndex: 0 });
  }

  window.updateMapState = function(st) {
    if (!st) return;
    pendingState = st;
    var pinEl = document.getElementById('pinCenter');
    if (pinEl) pinEl.style.display = st.isPinPicking ? 'block' : 'none';
    if (!map || !dynamicLayer || typeof L === 'undefined') return;

    dynamicLayer.clearLayers();
    var lat = Number(st.lat) || 17.385;
    var lng = Number(st.lng) || 78.4867;

    if ((st.surgeMultiplier || 1) > 1.04) {
      L.circle([lat, lng], {
        color: '#F97316', weight: 1.5, opacity: 0.45,
        fillColor: '#F97316', fillOpacity: 0.08, radius: 850,
      }).addTo(dynamicLayer);
    }

    var userIcon = L.divIcon({
      html:'<div style="width:18px;height:18px;border-radius:50%;background:#EA580C;border:3px solid white;box-shadow:0 0 12px rgba(249,115,22,0.65)"></div>',
      iconSize:[18,18], iconAnchor:[9,9], className:'',
    });
    L.marker([lat, lng], { icon: userIcon }).addTo(dynamicLayer);

    var markersData = Array.isArray(st.markers) ? st.markers : [];
    markersData.forEach(function(m) {
      var cls = m.label === 'FROM' ? 'from-label' : 'to-label';
      var icon = L.divIcon({
        html:'<span class="marker-label ' + cls + '">' + m.label + '</span>',
        className:'', iconAnchor:[20,12],
      });
      L.marker([m.coord.latitude, m.coord.longitude], { icon: icon }).addTo(dynamicLayer);
    });

    var route = Array.isArray(st.routeCoords) ? st.routeCoords : [];
    var routeSig = route.length > 1
      ? 'R:' + route.length + ':' + Number(route[0].latitude).toFixed(4) + ',' + Number(route[route.length - 1].latitude).toFixed(4)
      : '';
    var markerSig = markersData.map(function(m) {
      return m.label + ':' + Number(m.coord.latitude).toFixed(4) + ',' + Number(m.coord.longitude).toFixed(4);
    }).join('|');
    var targetSig = routeSig + '|' + markerSig + '|' + lat.toFixed(3) + ',' + lng.toFixed(3) + '|' + Boolean(st.isPinPicking);

    if (route.length > 1) {
      var poly = L.polyline(route.map(function(p) { return [p.latitude, p.longitude]; }), {
        color:'#F97316', weight:6, opacity:0.95,
      }).addTo(dynamicLayer);
      if (targetSig !== lastViewSig) {
        suppressPin = true;
        map.fitBounds(poly.getBounds(), { padding:[70, 70], maxZoom: 16 });
        setTimeout(function() { suppressPin = false; }, 350);
      }
    } else if (markersData.length >= 2 && !st.isPinPicking) {
      if (targetSig !== lastViewSig) {
        suppressPin = true;
        var mb = L.latLngBounds(markersData.map(function(m) { return [m.coord.latitude, m.coord.longitude]; }));
        map.fitBounds(mb, { padding:[70, 70], maxZoom: 16 });
        setTimeout(function() { suppressPin = false; }, 350);
      }
    } else if (markersData.length === 1 && !st.isPinPicking) {
      if (targetSig !== lastViewSig) {
        suppressPin = true;
        map.setView([markersData[0].coord.latitude, markersData[0].coord.longitude], 16);
        setTimeout(function() { suppressPin = false; }, 350);
      }
    } else if (!st.isPinPicking && targetSig !== lastViewSig) {
      suppressPin = true;
      map.setView([lat, lng], st.zoom || 15);
      setTimeout(function() { suppressPin = false; }, 350);
    }
    lastViewSig = targetSig;

    if (st.driverLocation) {
      var dIcon = L.divIcon({
        html:'<span style="font-size:24px">🏍️</span>',
        className:'', iconSize:[28,28], iconAnchor:[14,14],
      });
      L.marker([st.driverLocation.latitude, st.driverLocation.longitude], { icon: dIcon }).addTo(dynamicLayer);
    }

    var nearby = st.nearbyDrivers || {};
    Object.values(nearby).forEach(function(d) {
      var emoji = vehicleEmoji[d.vehicleType] || '🏍️';
      var nIcon = L.divIcon({
        html:'<span style="font-size:22px;display:block;transform:rotate(' + (d.heading || 0) + 'deg)">' + emoji + '</span>',
        className:'', iconSize:[28,28], iconAnchor:[14,14],
      });
      L.marker([d.lat, d.lng], { icon: nIcon }).addTo(dynamicLayer);
    });
  };

  function bootLeaflet() {
    if (typeof L === 'undefined') {
      document.getElementById('map').innerHTML = '<div class="map-status">Map engine failed to initialize</div>';
      return;
    }
    document.getElementById('map').innerHTML = '';
    var initLat = Number(pendingState.lat) || 17.385;
    var initLng = Number(pendingState.lng) || 78.4867;
    map = L.map('map', { zoomControl:false, attributionControl:false }).setView([initLat, initLng], pendingState.zoom || 15);
    createGridFallbackLayer().addTo(map);
    dynamicLayer = L.layerGroup().addTo(map);

    var voyagerDirect = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', { maxZoom:19, zIndex:1 });
    var osmDirect = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom:19, zIndex:2 });
    var arcgisDirect = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom:19, zIndex:3 });
    var proxyLayer = backendTileBase
      ? L.tileLayer(backendTileBase + '/api/locations/tile/voyager/{z}/{x}/{y}', { maxZoom:19, zIndex:4 })
      : null;

    var anyLoaded = false;
    var tier = 0;

    function advanceTiles() {
      if (anyLoaded) return;
      tier += 1;
      if (tier === 1) {
        if (proxyLayer) proxyLayer.addTo(map);
        osmDirect.addTo(map);
        setTimeout(advanceTiles, 2400);
      } else if (tier === 2) {
        arcgisDirect.addTo(map);
      }
    }

    [voyagerDirect, osmDirect, arcgisDirect, proxyLayer].forEach(function(layer) {
      if (!layer) return;
      layer.on('tileload', function() { anyLoaded = true; });
    });
    voyagerDirect.on('tileerror', advanceTiles);
    voyagerDirect.addTo(map);
    setTimeout(advanceTiles, 2000);

    map.on('moveend', function() {
      if (suppressPin || !pendingState || !pendingState.isPinPicking) return;
      var c = map.getCenter();
      postToParent({ type: 'PIN', lat: Number(c.lat), lng: Number(c.lng) });
    });

    window.updateMapState(pendingState);
    setTimeout(function() { map && map.invalidateSize(); }, 60);
    setTimeout(function() { map && map.invalidateSize(); }, 350);
    postToParent({ type: 'MAP_READY' });
  }

  window.addEventListener('message', function(ev) {
    try {
      var d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
      if (d && d.type === 'UPDATE_MAP_STATE') window.updateMapState(d.state);
    } catch(e) {}
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootLeaflet);
  } else {
    bootLeaflet();
  }
</script>
</body>
</html>`,
    []
  );

  const html = usingGoogle ? googleMapsHtml : fallbackHtml;
  const webViewBaseUrl = usingGoogle ? 'https://localhost' : BASE_URL;

  const handleMapMessage = useCallback(
    (rawData: any) => {
      try {
        const data = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
        if (data?.type === 'MAP_READY') {
          setWebViewError(false);
          pushMapState(latestStateRef.current);
        } else if (data?.type === 'GM_AUTH_FAILURE') {
          console.warn('Google Maps JS auth failed; switching to Leaflet map fallback');
          setUseFallbackMap(true);
        } else if ((data?.type === 'PIN' || data?.lat != null) && onRegionChange) {
          onRegionChange(data.lat, data.lng);
        }
      } catch (_) {}
    },
    [onRegionChange, pushMapState]
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onWebMessage = (event: MessageEvent) => handleMapMessage(event.data);
    window.addEventListener('message', onWebMessage);
    return () => window.removeEventListener('message', onWebMessage);
  }, [handleMapMessage]);

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.container, style]}>
        {React.createElement('iframe', {
          key: `${providerKey}-${remountNonce}`,
          ref: iframeRef,
          srcDoc: html,
          onLoad: () => pushMapState(latestStateRef.current),
          style: { width: '100%', height: '100%', border: 'none', display: 'block' },
          title: 'Customer Live Map',
        })}
      </View>
    );
  }

  return (
    <View
      collapsable={false}
      style={[styles.nativeContainer, style]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0) {
          setContainerSize((prev) =>
            prev && Math.round(prev.width) === Math.round(width) && Math.round(prev.height) === Math.round(height)
              ? prev
              : { width, height }
          );
        }
      }}
    >
      {containerSize && (
        <NativeWebView
          key={`${providerKey}-${remountNonce}`}
          ref={webViewRef}
          source={{ html, baseUrl: webViewBaseUrl }}
          originWhitelist={['*']}
          containerStyle={{ flex: 0, width: containerSize.width, height: containerSize.height }}
          style={{ flex: 0, width: containerSize.width, height: containerSize.height, backgroundColor: '#eef2f6' }}
          scrollEnabled={false}
          nestedScrollEnabled={false}
          javaScriptEnabled
          domStorageEnabled
          cacheEnabled
          allowFileAccess
          mixedContentMode="always"
          onLoadEnd={() => pushMapState(latestStateRef.current)}
          onRenderProcessGone={() => setRemountNonce((n) => n + 1)}
          onError={() => {
            if (remountNonce < 2) {
              setRemountNonce((n) => n + 1);
            } else {
              setWebViewError(true);
            }
          }}
          onMessage={(e) => handleMapMessage(e.nativeEvent.data)}
        />
      )}
      {webViewError && (
        <TouchableOpacity
          style={styles.reloadBadge}
          onPress={() => {
            setWebViewError(false);
            setRemountNonce((n) => n + 1);
          }}
        >
          <Text style={styles.reloadBadgeText}>Reload Map</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden' },
  nativeContainer: { flex: 1, backgroundColor: '#eef2f6' },
  webview: { flex: 1, backgroundColor: '#eef2f6' },
  loader: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#FFFDF9' },
  reloadBadge: {
    position: 'absolute',
    top: '35%',
    alignSelf: 'center',
    backgroundColor: '#F97316',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
  },
  reloadBadgeText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
});
