import React, { Suspense, useMemo, useState } from "react";
import Dialog from "@material-ui/core/Dialog";
import DialogActions from "@material-ui/core/DialogActions";
import DialogContent from "@material-ui/core/DialogContent";
import Button from "@material-ui/core/Button";
import CircularProgress from "@material-ui/core/CircularProgress";
import Typography from "@material-ui/core/Typography";

import { i18n } from "../../translate/i18n";

// The profile form comes on demand (it left the first download: formik, yup and lodash). While its file arrives, a small window says
// it is opening; if the file does not come (no internet, a new version published), the window says so and offers to try again, with
// the rest of the screen as it was: no reload of the tab and no blank page (this sits outside the error barrier of the pages).
export const loadProfile = () => import("../UserModal");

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

  componentDidCatch() { /* shown below; the screen behind stays as it was */ }

  render() {
    const { failed } = this.state;
    const { onRetry, onClose, children } = this.props;
    if (!failed) return children;
    return (
      <Dialog open onClose={onClose} aria-labelledby="profile-failed">
        <DialogContent>
          <Typography id="profile-failed" role="alert">{i18n.t("mainDrawer.appBar.user.profileFailed")}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>{i18n.t("mainDrawer.appBar.user.profileClose")}</Button>
          <Button color="primary" variant="contained" disableElevation onClick={onRetry}>{i18n.t("mainDrawer.appBar.user.profileRetry")}</Button>
        </DialogActions>
      </Dialog>
    );
  }
}

// load: where the form comes from (the tests give their own)
const LazyProfile = ({ open, onClose, userId, load = loadProfile }) => {
  // a failed import is remembered by React.lazy: "try again" makes a new one
  const [attempt, setAttempt] = useState(0);
  const UserModal = useMemo(() => React.lazy(load), [attempt, load]);
  return (
    <ProfileBarrier key={attempt} onRetry={() => setAttempt((n) => n + 1)} onClose={() => { onClose(); setAttempt((n) => n + 1); }}>
      <Suspense fallback={open ? <Opening onClose={onClose} /> : null}>
        <UserModal open={open} onClose={onClose} userId={userId} />
      </Suspense>
    </ProfileBarrier>
  );
};

export default LazyProfile;
