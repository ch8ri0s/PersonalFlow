import React from 'react';

interface ChangeHighlighterProps {
  original: any;
  enhanced: any;
  onFieldAccept?: (field: string, value: any) => void;
  onFieldReject?: (field: string) => void;
  acceptedFields?: Record<string, boolean>;
  rejectedFields?: Record<string, boolean>;
}

export const ChangeHighlighter: React.FC<ChangeHighlighterProps> = ({
  original,
  enhanced,
  onFieldAccept,
  onFieldReject,
  acceptedFields = {},
  rejectedFields = {},
}) => {
  // Find changed fields
  const changedFields = Object.keys(enhanced || {}).filter(
    (key) => enhanced[key] !== undefined && enhanced[key] !== original[key]
  );

  if (changedFields.length === 0) {
    return <div className="no-changes">No suggested updates.</div>;
  }

  return (
    <div className="change-highlighter">
      {changedFields.map((field) => {
        const accepted = acceptedFields[field];
        const rejected = rejectedFields[field];
        return (
          <div
            key={field}
            className={`field-diff-row${accepted ? ' accepted' : ''}${rejected ? ' rejected' : ''}`}
          >
            <div className="field-label font-medium text-sm text-muted-foreground">
              {field.replace(/_/g, ' ')}
            </div>
            <div className="field-values flex gap-2 items-center">
              <span className="text-xs text-muted-foreground line-through">
                {original[field] ?? <em>empty</em>}
              </span>
              <span className="arrow text-muted-foreground">→</span>
              <span className="suggested-value text-sm font-semibold bg-yellow-50 dark:bg-yellow-900/20 px-2 py-1 rounded">
                {enhanced[field] ?? <em>empty</em>}
              </span>
              {!accepted && !rejected && (
                <>
                  <button
                    className="btn-accept ml-2 text-green-600 hover:underline"
                    onClick={() =>
                      onFieldAccept && onFieldAccept(field, enhanced[field])
                    }
                  >
                    Accept
                  </button>
                  <button
                    className="btn-reject ml-1 text-red-500 hover:underline"
                    onClick={() => onFieldReject && onFieldReject(field)}
                  >
                    Reject
                  </button>
                </>
              )}
              {accepted && (
                <span className="accepted-label text-green-600 ml-2">
                  Accepted
                </span>
              )}
              {rejected && (
                <span className="rejected-label text-red-500 ml-2">
                  Rejected
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
