CREATE FUNCTION clinic_alert_identity_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND (NEW.id,NEW."organizationId",NEW."branchId",NEW.kind,NEW."sourceId",NEW."patientId",NEW."createdAt") IS DISTINCT FROM (OLD.id,OLD."organizationId",OLD."branchId",OLD.kind,OLD."sourceId",OLD."patientId",OLD."createdAt") THEN RAISE EXCEPTION 'Alert identity is immutable'; END IF;
 IF NEW.kind='waiting' AND NOT EXISTS(SELECT 1 FROM "QueueEntry" q WHERE q.id=NEW."sourceId" AND q."organizationId"=NEW."organizationId" AND q."branchId"=NEW."branchId" AND q."patientId"=NEW."patientId") THEN RAISE EXCEPTION 'Invalid queue alert source'; END IF;
 IF NEW.kind='receivable' AND NOT EXISTS(SELECT 1 FROM "Visit" v WHERE v.id=NEW."sourceId" AND v."organizationId"=NEW."organizationId" AND v."branchId"=NEW."branchId" AND v."patientId"=NEW."patientId") THEN RAISE EXCEPTION 'Invalid receivable alert source'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER clinic_alert_identity BEFORE INSERT OR UPDATE ON "ClinicOperationalAlert" FOR EACH ROW EXECUTE FUNCTION clinic_alert_identity_guard();
CREATE FUNCTION clinic_alert_state_identity_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW."userId",NEW."alertId",NEW."organizationId",NEW."branchId") IS DISTINCT FROM (OLD."userId",OLD."alertId",OLD."organizationId",OLD."branchId") THEN RAISE EXCEPTION 'Alert state identity is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER clinic_alert_state_identity BEFORE UPDATE ON "ClinicOperationalAlertState" FOR EACH ROW EXECUTE FUNCTION clinic_alert_state_identity_guard();
