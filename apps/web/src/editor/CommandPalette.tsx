import * as React from "react";
import { formatShortcut, searchCommands, type EditorCommand } from "./commands.ts";
import { EditorDialog } from "./EditorDialog.tsx";

export interface CommandPaletteProps {
  open: boolean;
  commands: readonly EditorCommand[];
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, commands, onClose }) => {
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const listId = React.useId();
  const results = searchCommands(commands, query);
  const bounded = results.length === 0 ? 0 : Math.min(active, results.length - 1);

  React.useEffect(() => {
    if (!open) {
      setQuery("");
      setActive(0);
    }
  }, [open]);

  const execute = (command: EditorCommand | undefined) => {
    if (!command || !command.available) return;
    command.run();
    if (command.id !== "palette") onClose();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => (results.length === 0 ? 0 : (index + 1) % results.length));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => (results.length === 0 ? 0 : (index - 1 + results.length) % results.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      execute(results[bounded]);
    }
  };

  return (
    <EditorDialog open={open} title="Polecenia" onClose={onClose} onKeyDown={onKeyDown}>
      <div className="lh-command-palette">
        <h2>Polecenia</h2>
        <input
          data-autofocus
          className="lh-command-search"
          role="searchbox"
          aria-label="Szukaj polecenia"
          aria-controls={listId}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
        />
        {results.length === 0 ? (
          <p role="status">Brak poleceń dla „{query.trim()}”.</p>
        ) : (
          <ul id={listId} className="lh-command-list" role="listbox" aria-label="Polecenia">
            {results.map((command, index) => {
              const optionId = `${listId}-${command.id}`;
              const reasonId = `${optionId}-reason`;
              const shortcut = formatShortcut(command.shortcut);
              return (
                <li key={command.id}>
                  <div
                    id={optionId}
                    role="option"
                    aria-selected={index === bounded}
                    aria-disabled={command.available ? undefined : true}
                    aria-describedby={!command.available || command.shortcutConflict ? reasonId : undefined}
                    className="lh-command-option"
                    onClick={() => execute(command)}
                  >
                    <span>{command.label}</span>
                    {shortcut ? <span>{shortcut}</span> : null}
                  </div>
                  {!command.available ? (
                    <p id={reasonId} className="lh-command-reason">
                      {command.unavailableReason}
                    </p>
                  ) : null}
                  {command.shortcutConflict ? (
                    <p id={reasonId} className="lh-command-reason">
                      Skrót jest przypisany więcej niż jednemu poleceniu.
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </EditorDialog>
  );
};
