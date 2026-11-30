import { createNavigationContainerRef, CommonActions } from '@react-navigation/native';

export const navigationRef = createNavigationContainerRef<any>();

interface PendingRoute {
  name: string;
  params?: Record<string, any>;
}

let pendingNavigation: PendingRoute | null = null;

function isInsideAuthenticatedStack(): boolean {
  if (!navigationRef.isReady()) return false;
  try {
    const state = navigationRef.getRootState();
    const activeRoot = state?.routes?.[state.index ?? 0];
    return activeRoot?.name === 'Main';
  } catch {
    return false;
  }
}

export function navigateSafely(name: string, params?: Record<string, any>): boolean {
  if (!navigationRef.isReady() || !isInsideAuthenticatedStack()) {
    pendingNavigation = { name, params };
    return false;
  }
  pendingNavigation = null;
  try {
    navigationRef.dispatch(CommonActions.navigate({ name, params }));
    return true;
  } catch (err) {
    console.warn('[NavigationRef] Navigation error:', err);
    return false;
  }
}

export function flushPendingNavigation(): boolean {
  if (!pendingNavigation) return false;
  if (!navigationRef.isReady() || !isInsideAuthenticatedStack()) {
    return false;
  }
  const target = pendingNavigation;
  pendingNavigation = null;
  try {
    navigationRef.dispatch(CommonActions.navigate({ name: target.name, params: target.params }));
    return true;
  } catch (err) {
    console.warn('[NavigationRef] Flush navigation error:', err);
    return false;
  }
}

export function clearPendingNavigation(): void {
  pendingNavigation = null;
}
