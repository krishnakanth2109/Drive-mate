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

interface Coord {
  latitude: number;
  longitude: number;
}

interface RoutePoint {
  latitude: number;
  longitude: number;
}

interface Props {
  center?: Coord | null;
  googleMapsKey?: string | null;
  zoom?: number;
  pickupCoord?: { lat: number; lng: number } | null;
  dropCoord?: { lat: number; lng: number } | null;
  routeCoords?: RoutePoint[];
  showTraffic?: boolean;
  surgeMultiplier?: number;
  activeGeofenceTarget?: 'pickup' | 'drop' | null;
  isWithinGeofence?: boolean;
  style?: any;
}

export default function RiderWebMapView({
  center,
  googleMapsKey,
  zoom = 15,
  pickupCoord,
  dropCoord,
  routeCoords = [],
  showTraffic = true,
  surgeMultiplier = 1.0,
  activeGeofenceTarget = null,
  isWithinGeofence = false,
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

  const safeLat = Number.isFinite(Number(center?.latitude)) ? Number(center?.latitude) : 17.385;
  const safeLng = Number.isFinite(Number(center?.longitude)) ? Number(center?.longitude) : 78.4867;
  const usingGoogle = !useFallbackMap && !!validGoogleKey;
  const providerKey = usingGoogle ? `google-${validGoogleKey}` : 'leaflet';

  const mapState = useMemo(
    () => ({
      lat: safeLat,
      lng: safeLng,
      zoom,
      pickupCoord: pickupCoord || null,
      dropCoord: dropCoord || null,
      routeCoords,
      showTraffic,
      surgeMultiplier,
      activeGeofenceTarget,
      isWithinGeofence,
    }),
    [safeLat, safeLng, zoom, pickupCoord, dropCoord, routeCoords, showTraffic, surgeMultiplier, activeGeofenceTarget, isWithinGeofence]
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
    html, body, #map { width:100%; height:100%; min-height:100vh; background:#e2e8f0; }
  </style>
</head>
<body>
<div id="map"></div>
<script>
  let map = null;
  let overlays = [];
  let trafficLayer = null;
  let pendingState = ${initialJson};

  function postToParent(payload) {
    var msg = JSON.stringify(payload);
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
    if (!map || !window.google || !window.google.maps) return;

    clearOverlays();
    var center = { lat: Number(st.lat) || 17.385, lng: Number(st.lng) || 78.4867 };

    if (st.showTraffic && google.maps.TrafficLayer) {
      if (!trafficLayer) trafficLayer = new google.maps.TrafficLayer();
      trafficLayer.setMap(map);
    } else if (trafficLayer) {
      trafficLayer.setMap(null);
    }

    if ((st.surgeMultiplier || 1) > 1.04) {
      overlays.push(new google.maps.Circle({
        strokeColor: '#f72585', strokeOpacity: 0.4, strokeWeight: 1.5,
        fillColor: '#f72585', fillOpacity: 0.1, map: map, center: center, radius: 1000,
      }));
    }

    overlays.push(new google.maps.Marker({
      position: center,
      map: map,
      icon: { path: google.maps.SymbolPath.CIRCLE, scale: 10, fillColor: '#2563eb', fillOpacity: 1, strokeColor: 'white', strokeWeight: 2.5 },
      title: 'Captain Location',
    }));

    var fitPoints = [];
    if (st.pickupCoord) {
      var pPos = { lat: Number(st.pickupCoord.lat), lng: Number(st.pickupCoord.lng) };
      overlays.push(new google.maps.Marker({
        position: pPos, map: map,
        label: { text: 'FROM', color: 'white', fontWeight: 'bold', fontSize: '11px' },
        icon: { path: google.maps.SymbolPath.CIRCLE, scale: 14, fillColor: '#10b981', fillOpacity: 1, strokeColor: 'white', strokeWeight: 2 },
      }));
      fitPoints.push(pPos);
    }
    if (st.dropCoord) {
      var dPos = { lat: Number(st.dropCoord.lat), lng: Number(st.dropCoord.lng) };
      overlays.push(new google.maps.Marker({
        position: dPos, map: map,
        label: { text: 'TO', color: 'white', fontWeight: 'bold', fontSize: '11px' },
        icon: { path: google.maps.SymbolPath.CIRCLE, scale: 14, fillColor: '#f72585', fillOpacity: 1, strokeColor: 'white', strokeWeight: 2 },
      }));
      fitPoints.push(dPos);
    }

    if (st.activeGeofenceTarget === 'pickup' && st.pickupCoord) {
      overlays.push(new google.maps.Circle({
        strokeColor: st.isWithinGeofence ? '#10b981' : '#3b82f6', strokeOpacity: 0.9, strokeWeight: 2,
        fillColor: st.isWithinGeofence ? '#10b981' : '#3b82f6', fillOpacity: st.isWithinGeofence ? 0.24 : 0.14,
        map: map, center: { lat: Number(st.pickupCoord.lat), lng: Number(st.pickupCoord.lng) }, radius: 50,
      }));
    }
    if (st.activeGeofenceTarget === 'drop' && st.dropCoord) {
      overlays.push(new google.maps.Circle({
        strokeColor: st.isWithinGeofence ? '#10b981' : '#f72585', strokeOpacity: 0.9, strokeWeight: 2,
        fillColor: st.isWithinGeofence ? '#10b981' : '#f72585', fillOpacity: st.isWithinGeofence ? 0.24 : 0.14,
        map: map, center: { lat: Number(st.dropCoord.lat), lng: Number(st.dropCoord.lng) }, radius: 50,
      }));
    }

    var route = Array.isArray(st.routeCoords) ? st.routeCoords : [];
    if (route.length > 1) {
      overlays.push(new google.maps.Polyline({
        path: route.map(function(p) { return { lat: p.latitude, lng: p.longitude }; }),
        geodesic: true, strokeColor: '#f72585', strokeOpacity: 0.92, strokeWeight: 5, map: map,
      }));
      var rb = new google.maps.LatLngBounds();
      route.forEach(function(p) { rb.extend({ lat: p.latitude, lng: p.longitude }); });
      map.fitBounds(rb, { top: 110, right: 40, bottom: 320, left: 40 });
    } else if (fitPoints.length >= 2) {
      var mb = new google.maps.LatLngBounds();
      fitPoints.forEach(function(p) { mb.extend(p); });
      map.fitBounds(mb, { top: 110, right: 40, bottom: 320, left: 40 });
    } else {
      map.setCenter(center);
      map.setZoom(st.zoom || 15);
    }
  };

  function initMap() {
    var initCenter = { lat: Number(pendingState.lat) || 17.385, lng: Number(pendingState.lng) || 78.4867 };
    map = new google.maps.Map(document.getElementById('map'), {
      center: initCenter,
      zoom: pendingState.zoom || 15,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      gestureHandling: 'greedy',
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
    html, body, #map { width:100%; height:100%; min-height:100vh; background:#e2e8f0; overflow:hidden; }
    .marker-label { background:white; border-radius:6px; padding:3px 8px; font-size:11px; font-weight:800; white-space:nowrap; box-shadow:0 2px 8px rgba(0,0,0,0.28); }
    .from-label { background:#10b981; color:white; }
    .to-label { background:#f72585; color:white; }
    .map-offline { display:flex; align-items:center; justify-content:center; height:100%; font-family:sans-serif; color:#475569; font-size:13px; font-weight:600; }
  </style>
</head>
<body>
<div id="map"><div class="map-offline">Initializing live map...</div></div>
<script>${LEAFLET_JS}</script>
<script>
  let map = null;
  let dynamicLayer = null;
  let lastViewSig = '';
  let pendingState = ${initialJson};
  const backendTileBase = ${JSON.stringify(normalizedTileBase)};

  function postToParent(payload) {
    var msg = JSON.stringify(payload);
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
    if (!map || !dynamicLayer || typeof L === 'undefined') return;

    dynamicLayer.clearLayers();
    var lat = Number(st.lat) || 17.385;
    var lng = Number(st.lng) || 78.4867;

    if ((st.surgeMultiplier || 1) > 1.04) {
      L.circle([lat, lng], {
        color: '#f72585', weight: 1.5, opacity: 0.45,
        fillColor: '#f72585', fillOpacity: 0.1, radius: 950,
      }).addTo(dynamicLayer);
    }

    var riderIcon = L.divIcon({
      html:'<div style="width:16px;height:16px;border-radius:50%;background:#2563eb;border:3px solid white;box-shadow:0 0 10px rgba(37,99,235,0.65)"></div>',
      iconSize:[16,16], iconAnchor:[8,8], className:'',
    });
    L.marker([lat, lng], { icon: riderIcon }).addTo(dynamicLayer);

    var fitCoords = [];
    if (st.pickupCoord) {
      var pLat = Number(st.pickupCoord.lat);
      var pLng = Number(st.pickupCoord.lng);
      var fromIcon = L.divIcon({ html:'<span class="marker-label from-label">FROM</span>', className:'', iconAnchor:[20,12] });
      L.marker([pLat, pLng], { icon: fromIcon }).addTo(dynamicLayer);
      fitCoords.push([pLat, pLng]);
    }
    if (st.dropCoord) {
      var dLat = Number(st.dropCoord.lat);
      var dLng = Number(st.dropCoord.lng);
      var toIcon = L.divIcon({ html:'<span class="marker-label to-label">TO</span>', className:'', iconAnchor:[14,12] });
      L.marker([dLat, dLng], { icon: toIcon }).addTo(dynamicLayer);
      fitCoords.push([dLat, dLng]);
    }

    if (st.activeGeofenceTarget === 'pickup' && st.pickupCoord) {
      L.circle([Number(st.pickupCoord.lat), Number(st.pickupCoord.lng)], {
        color: st.isWithinGeofence ? '#10b981' : '#3b82f6', weight: 2,
        fillColor: st.isWithinGeofence ? '#10b981' : '#3b82f6',
        fillOpacity: st.isWithinGeofence ? 0.24 : 0.14, radius: 50,
      }).addTo(dynamicLayer);
    }
    if (st.activeGeofenceTarget === 'drop' && st.dropCoord) {
      L.circle([Number(st.dropCoord.lat), Number(st.dropCoord.lng)], {
        color: st.isWithinGeofence ? '#10b981' : '#f72585', weight: 2,
        fillColor: st.isWithinGeofence ? '#10b981' : '#f72585',
        fillOpacity: st.isWithinGeofence ? 0.24 : 0.14, radius: 50,
      }).addTo(dynamicLayer);
    }

    var route = Array.isArray(st.routeCoords) ? st.routeCoords : [];
    var routeSig = route.length > 1
      ? 'R:' + route.length + ':' + Number(route[0].latitude).toFixed(4) + ',' + Number(route[route.length - 1].latitude).toFixed(4)
      : '';
    var coordSig = (st.pickupCoord ? Number(st.pickupCoord.lat).toFixed(4) : 'np') + '|' + (st.dropCoord ? Number(st.dropCoord.lat).toFixed(4) : 'nd');
    var targetSig = routeSig + '|' + coordSig + '|' + lat.toFixed(3) + ',' + lng.toFixed(3);

    if (route.length > 1) {
      var poly = L.polyline(route.map(function(p) { return [p.latitude, p.longitude]; }), { color:'#f72585', weight:5 }).addTo(dynamicLayer);
      if (targetSig !== lastViewSig) {
        map.fitBounds(poly.getBounds(), { padding:[70,70], maxZoom: 16 });
      }
    } else if (fitCoords.length >= 2) {
      if (targetSig !== lastViewSig) {
        map.fitBounds(L.latLngBounds(fitCoords), { padding:[70,70], maxZoom: 16 });
      }
    } else if (targetSig !== lastViewSig) {
      map.setView([lat, lng], st.zoom || 15);
    }
    lastViewSig = targetSig;
  };

  function bootLeaflet() {
    if (typeof L === 'undefined') {
      document.getElementById('map').innerHTML = '<div class="map-offline">Map engine failed to initialize</div>';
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
        const parsed = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
        if (parsed?.type === 'MAP_READY') {
          setWebViewError(false);
          pushMapState(latestStateRef.current);
        } else if (parsed?.type === 'GM_AUTH_FAILURE') {
          setUseFallbackMap(true);
        }
      } catch {}
    },
    [pushMapState]
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onWebMsg = (event: MessageEvent) => handleMapMessage(event.data);
    window.addEventListener('message', onWebMsg);
    return () => window.removeEventListener('message', onWebMsg);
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
          title: 'Rider Live Map',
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
          style={{ flex: 0, width: containerSize.width, height: containerSize.height, backgroundColor: '#e2e8f0' }}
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
  nativeContainer: { flex: 1, backgroundColor: '#e2e8f0' },
  webview: { flex: 1, backgroundColor: '#e2e8f0' },
  loader: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#e2e8f0' },
  reloadBadge: {
    position: 'absolute',
    top: '35%',
    alignSelf: 'center',
    backgroundColor: '#f72585',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
  },
  reloadBadgeText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
});
