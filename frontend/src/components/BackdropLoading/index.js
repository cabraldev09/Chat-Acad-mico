import React from "react";

import BrandLoader from "../BrandLoader";

// While the app opens or a public page downloads: the background of the app with the ring of the brand (no black curtain).
const BackdropLoading = () => <BrandLoader screen size={44} />;

export default BackdropLoading;
