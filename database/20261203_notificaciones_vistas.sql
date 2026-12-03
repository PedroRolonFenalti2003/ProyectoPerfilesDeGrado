DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'titulacion' AND table_name = 'usuarios' AND column_name = 'notificaciones_vistas_en') THEN
    ALTER TABLE titulacion.usuarios ADD COLUMN notificaciones_vistas_en timestamptz;
  END IF;
END $$;
