import { mount } from "svelte";

import App from "./App.svelte";
import { restorePopup } from "./popup-state.svelte";

import "./style.css";

await restorePopup();
mount(App, { target: document.body });
