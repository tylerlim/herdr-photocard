// Photocard: a photo gallery panel for the Herdr app.
// A copy opened with props { settings: true } is the settings page; any other copy is the panel.

import { View } from "gpui-kit";
import { props, theme } from "herdr";
import { Panel } from "./panel.js";
import { SettingsPage } from "./settings.js";

export default class Photocard extends View {
  init(_props, cx) {
    this.view = props()?.settings ? new SettingsPage(cx) : new Panel(cx);
  }

  render() {
    return this.view.render(theme());
  }

  async close() {
    this.view.close();
  }
}
