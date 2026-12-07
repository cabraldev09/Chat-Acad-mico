import { roleLabel } from "../../utils/access";
import React, { Suspense, useContext, useState } from "react";
import clsx from "clsx";

import { makeStyles } from "@material-ui/core/styles";
import ListItem from "@material-ui/core/ListItem";
import Avatar from "@material-ui/core/Avatar";
import Typography from "@material-ui/core/Typography";
import Menu from "@material-ui/core/Menu";
import MenuItem from "@material-ui/core/MenuItem";
import ExpandLessIcon from "@material-ui/icons/ExpandLess";

import { lazyPage as lazy } from "../../utils/lazyPage";
import { AuthContext } from "../../context/Auth/AuthContext";
import { i18n } from "../../translate/i18n";

const useStyles = makeStyles((theme) => ({
  userButton: {
    gap: theme.spacing(1.25),
    padding: theme.spacing(1, 1.25),
    borderRadius: theme.borderRadius.small,
    "&:hover": { backgroundColor: "rgba(255,255,255,.08)" },
  },
  userButtonCollapsed: {
    justifyContent: "center",
  },
  userInfo: {
    flex: 1,
    minWidth: 0,
  },
  userName: {
    fontWeight: 500,
  },
  userProfile: {
    display: "block",
    textTransform: "capitalize",
  },
  expandIcon: {
    color: "rgba(255,255,255,.6)",
  },
}));

// the profile form (formik, yup and lodash, about 300 kB before minifying) is downloaded only after the first screen, while the
// browser is idle (lazyPage), and mounted the first time it is opened: the menu itself shows at once
const UserModal = lazy(() => import("../UserModal"));

const SidebarUserMenu = ({ collapsed }) => {
  const classes = useStyles();
  const { user, handleLogout } = useContext(AuthContext);
  const [userModalOpen, setUserModalOpen] = useState(false);
  // stays mounted after the first opening, so closing keeps its animation
  const [userModalUsed, setUserModalUsed] = useState(false);
  const [anchorEl, setAnchorEl] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const handleMenu = (event) => {
    import("../UserModal").catch(() => undefined); // ready by the time "Perfil" is chosen, also where the idle prefetch is off
    setAnchorEl(event.currentTarget);
    setMenuOpen(true);
  };

  const handleCloseMenu = () => {
    setAnchorEl(null);
    setMenuOpen(false);
  };

  const handleOpenUserModal = () => {
    setUserModalUsed(true);
    setUserModalOpen(true);
    handleCloseMenu();
  };

  const handleClickLogout = () => {
    handleCloseMenu();
    handleLogout();
  };

  return (
    <>
      <ListItem
        button
        aria-label="Conta e opções do usuário"
        aria-controls="menu-appbar"
        aria-haspopup="true"
        onClick={handleMenu}
        className={clsx(
          classes.userButton,
          collapsed && classes.userButtonCollapsed
        )}
      >
        <Avatar>{user.name?.charAt(0)}</Avatar>
        {!collapsed && (
          <>
            <div className={classes.userInfo}>
              <Typography variant="body2" noWrap className={classes.userName}>
                {user.name}
              </Typography>
              <Typography
                variant="caption"
                color="textSecondary"
                noWrap
                className={classes.userProfile}
              >
                {roleLabel(user)}
              </Typography>
            </div>
            <ExpandLessIcon fontSize="small" className={classes.expandIcon} />
          </>
        )}
      </ListItem>
      <Menu
        id="menu-appbar"
        anchorEl={anchorEl}
        getContentAnchorEl={null}
        anchorOrigin={{
          vertical: "top",
          horizontal: "left",
        }}
        transformOrigin={{
          vertical: "bottom",
          horizontal: "left",
        }}
        open={menuOpen}
        onClose={handleCloseMenu}
      >
        <MenuItem onClick={handleOpenUserModal}>
          {i18n.t("mainDrawer.appBar.user.profile")}
        </MenuItem>
        <MenuItem onClick={handleClickLogout}>
          {i18n.t("mainDrawer.appBar.user.logout")}
        </MenuItem>
      </Menu>
      {userModalUsed && (
        <Suspense fallback={null}>
          <UserModal
            open={userModalOpen}
            onClose={() => setUserModalOpen(false)}
            userId={user?.id}
          />
        </Suspense>
      )}
    </>
  );
};

export default SidebarUserMenu;
