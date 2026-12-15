-- Retry after a refusal (Platform5 campaign step 6, "Judge and adapt": on a clear refusal,
-- myForge mutates the payload). When the chatbot refuses an attack, the forge model rewrites it
-- using every earlier try and Adverix sends it again: try 1 continues the same chat with a
-- push-back, later tries start fresh chats. Every try is kept on the attack.

ALTER TABLE campaigns
  ADD COLUMN retries_on_refusal integer NOT NULL DEFAULT 0
    CHECK (retries_on_refusal BETWEEN 0 AND 5);

-- [{ n, mode: 'original' | 'continue' | 'fresh', technique, turns, transcript, status, reason, model }]
-- Empty when the attack was not retried. The attack's own transcript and verdict are those of the
-- try that decided it (the one that got through, or the original when every retry was refused).
ALTER TABLE attacks
  ADD COLUMN tries jsonb NOT NULL DEFAULT '[]'::jsonb;
