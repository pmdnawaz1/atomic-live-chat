import React from 'react';
import { Sheet, ListGroup, ListRow } from '../ui/Sheet';
import type { AttachmentKind } from '../attachments/extract';

/** Kind picker shown by the chat input's attach button. States support honestly. */
export default function AttachSheet({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (kind: AttachmentKind) => void;
}) {
  const run = (kind: AttachmentKind) => {
    onClose();
    onPick(kind);
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Attach a file">
      <ListGroup footer="PDFs and images are read as text, on your device. Photos of scenes can't be understood — only printed text.">
        <ListRow
          icon="document-text-outline"
          title="PDF document"
          subtitle="First 8 pages, read as text"
          onPress={() => run('pdf')}
        />
        <ListRow
          icon="image-outline"
          title="Image"
          subtitle="Photo or screenshot, read as text"
          onPress={() => run('image')}
        />
        <ListRow
          icon="document-outline"
          title="Text file"
          subtitle=".txt, .md, .json and friends"
          onPress={() => run('text')}
        />
      </ListGroup>
    </Sheet>
  );
}
