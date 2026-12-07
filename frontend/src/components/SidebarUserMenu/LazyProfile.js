import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Dialog from "@material-ui/core/Dialog";
import DialogActions from "@material-ui/core/DialogActions";
import DialogContent from "@material-ui/core/DialogContent";
import Button from "@material-ui/core/Button";
import CircularProgress from "@material-ui/core/CircularProgress";
import Typography from "@material-ui/core/Typography";

import { i18n } from "../../translate/i18n";
import { withoutReload } from "../../utils/lazyPage";

// The profile form comes on demand (it left the first download: formik, yup and lodash). While its file arrives, a small window says
// it is opening; if the file does not come (no internet, a new version published), the window says so and offers to try again, with
// the rest of the screen as it was: no reload of the tab and no blank page (this sits outside the error barrier of the pages).
// Closing the warning closes it; the next try is "Tentar de novo" or opening "Perfil" again.
export const loadProfile = () => withoutReload(() => import("../UserModal"));

const Opening = ({ onClose }) => (
  <Dialog open onClose={onClose} aria-labelledby="profile-opening">
    <DialogContent style={{ display: "flex", alignItems: "center", gap: 16, minWidth: 260 }}>
      <CircularProgress size={24} aria-hidden="true" />
      <Typography id="profile-opening" role="status">{i18n.t("mainDrawer.appBar.user.profileOpening")}</Typography>
    </DialogContent>
  </Dialog>
);

class ProfileBarrier extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    // the screen behind stays as it was; the warning below says what happened
    if (this.props.onFailed) this.props.onFailed();
  }

  render() {
    const { failed } = this.state;
    const { open, onRetry, onClose, children, again } = this.props;
    if (!failed) return children;
    // the second failure in a row may be a new version published (the old file no longer exists): trying again does not help, reloading
    // the page does. The person chooses (the screen is never reloaded by itself here)
    return (
      <Dialog open={!!open} onClose={onClose} aria-labelledby="profile-failed">
        <DialogContent>
          <Typography id="profile-failed" role="alert">{i18n.t(again ? "mainDrawer.appBar.user.profileFailedAgain" : "mainDrawer.appBar.user.profileFailed")}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>{i18n.t("mainDrawer.appBar.user.profileClose")}</Button>
          {again && <Button onClick={() => window.location.reload()}>{i18n.t("mainDrawer.appBar.user.profileReload")}</Button>}
          <Button color="primary" variant="contained" disableElevation onClick={onRetry}>{i18n.t("mainDrawer.appBar.user.profileRetry")}</Button>
        </DialogActions>
      </Dialog>
    );
  }
}

// load: where the form comes from (the tests give their own)
const LazyProfile = ({ open, onClose, userId, load = loadProfile }) => {
  // a failed import is remembered by React.lazy: a new try makes a new one
  const [attempt, setAttempt] = useState(0);
  const failed = useRef(false);
  // how many tries failed in a row (a success starts over)
  const [failures, setFailures] = useState(0);
  // the file arrived: the count of failures starts over
  const UserModal = useMemo(() => React.lazy(() => Promise.resolve().then(load).then((m) => { setFailures(0); return m; })), [attempt, load]);
  const retry = () => { failed.current = false; setAttempt((n) => n + 1); };
  // opening "Perfil" again after a failure tries again (closing the warning does not)
  useEffect(() => { if (open && failed.current) retry(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ProfileBarrier key={attempt} open={open} again={failures >= 2} onFailed={() => { failed.current = true; setFailures((n) => n + 1); }} onRetry={retry} onClose={onClose}>
      <Suspense fallback={open ? <Opening onClose={onClose} /> : null}>
        <UserModal open={open} onClose={onClose} userId={userId} />
      </Suspense>
    </ProfileBarrier>
  );
};

export default LazyProfile;
