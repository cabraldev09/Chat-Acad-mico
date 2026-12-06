import React, { createContext, useContext } from "react";

import { makeStyles } from "@material-ui/core/styles";
import Container from "@material-ui/core/Container";

const useStyles = makeStyles((theme) => ({
  mainContainer: {
    flex: 1,
    // padding: theme.spacing(2),
    // height: `calc(100% - 48px)`,
    padding: 0,
    height: `calc(100% - ${theme.sizing.appBar}px - var(--alerts-h, 0px))`,
    [theme.breakpoints.up("sm")]: {
      padding: theme.spacing(2),
    },
  },

  contentWrapper: {
    height: "100%",
    overflowY: "hidden",
    display: "flex",
    flexDirection: "column",
  },
}));

// A page opened inside another one (the panel of Configurações): no height of the screen and no padding of its own, the panel holds it
export const EmbeddedContext = createContext(false);

const MainContainer = ({ children }) => {
  const classes = useStyles();
  const embedded = useContext(EmbeddedContext);
  if (embedded) return <div className="embedded-page" style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, minWidth: 0 }}>{children}</div>;

  return (
    <Container className={classes.mainContainer} maxWidth={false}>
      <div className={`${classes.contentWrapper} ui-page-enter`}>{children}</div>
    </Container>
  );
};

export default MainContainer;
