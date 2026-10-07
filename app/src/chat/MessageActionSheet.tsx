import React from 'react';
import { Sheet, ListGroup, ListRow } from '../ui/Sheet';
import type { IconName } from '../ui/Icon';

export interface MessageAction {
  key: string;
  label: string;
  icon: IconName;
  destructive?: boolean;
  onPress: () => void;
}

export default function MessageActionSheet({
  visible,
  onClose,
  actions,
}: {
  visible: boolean;
  onClose: () => void;
  actions: MessageAction[];
}) {
  const regular = actions.filter((a) => !a.destructive);
  const destructive = actions.filter((a) => a.destructive);
  const run = (action: MessageAction) => {
    onClose();
    action.onPress();
  };

  return (
    <Sheet visible={visible} onClose={onClose}>
      <ListGroup>
        {regular.map((action) => (
          <ListRow
            key={action.key}
            icon={action.icon}
            title={action.label}
            onPress={() => run(action)}
          />
        ))}
      </ListGroup>
      {destructive.length > 0 && (
        <ListGroup>
          {destructive.map((action) => (
            <ListRow
              key={action.key}
              icon={action.icon}
              title={action.label}
              destructive
              onPress={() => run(action)}
            />
          ))}
        </ListGroup>
      )}
    </Sheet>
  );
}
