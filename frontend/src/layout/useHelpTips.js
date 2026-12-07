import { useCallback, useContext, useEffect, useState } from "react";

import api from "../services/api";
import toastError from "../errors/toastError";
import { AuthContext } from "../context/Auth/AuthContext";

// As dicas que a pessoa dispensou ficam nas preferências dela (GET e PUT /me/preferences, helpDismissed): vão com ela para outro aparelho.
// Um só estado para o aviso e para o botão de ajuda (os dois mostram o mesmo e um muda o outro).
const store = { userId: null, dismissed: null, loading: false, listeners: new Set() };
const publish = (dismissed) => { store.dismissed = dismissed; store.listeners.forEach((fn) => fn(dismissed)); };

const ensure = (userId) => {
  if (store.userId !== userId) { store.userId = userId; store.dismissed = null; store.loading = false; }
  if (store.dismissed !== null || store.loading) return;
  store.loading = true;
  api.get("/me/preferences")
    .then(({ data }) => publish(Array.isArray(data && data.helpDismissed) ? data.helpDismissed : []))
    // when the preferences cannot be read the tips show (harmless: dismissing one tries to save again)
    .catch(() => publish([]))
    .finally(() => { store.loading = false; });
};

const useHelpTips = () => {
  const { user } = useContext(AuthContext);
  const userId = user && user.id;
  const [dismissed, setDismissed] = useState(store.userId === userId ? store.dismissed : null);
  useEffect(() => {
    if (!userId) return undefined;
    store.listeners.add(setDismissed);
    ensure(userId);
    setDismissed(store.userId === userId ? store.dismissed : null);
    return () => { store.listeners.delete(setDismissed); };
  }, [userId]);

  const save = useCallback(async (next) => {
    const before = store.dismissed || [];
    publish(next);
    try { await api.put("/me/preferences", { helpDismissed: next }); } catch (err) { publish(before); toastError(err); }
  }, []);
  const dismiss = useCallback((key) => save([...new Set([...(store.dismissed || []), key])]), [save]);
  const restore = useCallback((key) => save((store.dismissed || []).filter((k) => k !== key)), [save]);
  return { loaded: dismissed !== null, dismissed: dismissed || [], dismiss, restore };
};

// for the tests: forget what was read
export const resetHelpTips = () => { store.userId = null; store.dismissed = null; store.loading = false; };

export default useHelpTips;
