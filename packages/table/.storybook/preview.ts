import type { Preview } from "@storybook/react-vite";
import "../stories/theme.css";
import "@dreamboard-games/table/styles.css";
import "../stories/presentation.css";
const preview: Preview = {
  parameters: { layout: "centered" },
};
export default preview;
