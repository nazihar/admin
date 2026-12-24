-- The activity log can only grow. Changing or removing an entry is refused.
CREATE FUNCTION refuse_activity_log_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'The activity log cannot be changed';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER activity_log_is_permanent
BEFORE UPDATE OR DELETE OR TRUNCATE ON "activity_log"
FOR EACH STATEMENT EXECUTE FUNCTION refuse_activity_log_change();
