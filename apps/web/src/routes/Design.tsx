import * as React from "react";
import { Link } from "react-router-dom";
import { Button } from "../components/Button";

export const Design: React.FC = () => {
  return (
    <div className="lh-route lh-design">
      <h1>Design</h1>
      <p className="lh-subtitle">Canvas editor. Frame, shape, text, and layer tools.</p>
      <div className="lh-design-toolbar">
        <Button variant="ghost" size="compact">Select (V)</Button>
        <Button variant="ghost" size="compact">Frame (F)</Button>
        <Button variant="ghost" size="compact">Shape</Button>
        <Button variant="ghost" size="compact">Text (T)</Button>
        <Button variant="ghost" size="compact">Hand (H)</Button>
      </div>
      <div className="lh-design-canvas">
        <div className="lh-canvas-placeholder">
          <p>Empty canvas — press F to create a frame.</p>
          <Link to="/p/Forma/design/overview"><Button variant="primary">Create frame</Button></Link>
        </div>
      </div>
    </div>
  );
};
