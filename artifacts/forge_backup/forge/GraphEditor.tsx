import React from 'react';
import ForgeGraphEditor from './ForgeGraphEditor';

type GraphEditorProps = {
  onSave: (spell: any) => void;
  onClose: () => void;
};

export default function GraphEditor({ onSave, onClose }: GraphEditorProps) {
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
      <ForgeGraphEditor onSave={onSave} onClose={onClose} />
    </div>
  );
}