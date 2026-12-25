-- Datos FICTICIOS para desarrollo. No usar en producción.
-- Se puede ejecutar más de una vez sin duplicar filas.

insert into public.centers (id, organization_id, name) values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000000a', 'San Sebastián de los Reyes'),
  ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-00000000000a', 'Alcobendas')
on conflict do nothing;

insert into public.events
  (id, center_id, name, description, category, location, contact,
   starts_at, ends_at, registration_deadline, capacity, status)
values
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000001',
   'Iniciación al pádel', 'Sesión para principiantes. Material incluido.', 'deporte',
   'Pistas municipales', 'eventos@example.com',
   now() + interval '14 days', now() + interval '14 days 2 hours', now() + interval '12 days', 12, 'published'),
  ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000002',
   'Ruta de senderismo', 'Ruta circular de dificultad baja.', 'deporte',
   'Aparcamiento del parque', 'eventos@example.com',
   now() + interval '30 days', now() + interval '30 days 4 hours', now() + interval '27 days', 20, 'draft'),
  ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-000000000001',
   'Torneo de bádminton', 'Torneo amistoso por parejas.', 'deporte',
   'Polideportivo', 'eventos@example.com',
   now() - interval '10 days', now() - interval '10 days' + interval '3 hours', now() - interval '12 days', 16, 'published')
on conflict do nothing;

insert into public.registrations (event_id, work_center_id, full_name, email, attendance) values
  ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-000000000001', 'Persona Ficticia Uno', 'uno@example.com', 'attended'),
  ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-000000000002', 'Persona Ficticia Dos', 'dos@example.com', 'attended'),
  ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-000000000002', 'Persona Ficticia Tres', 'tres@example.com', 'absent'),
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000002', 'Persona Ficticia Uno', 'uno@example.com', 'pending')
on conflict do nothing;

-- Son datos de ejemplo: no se escribe a nadie.
delete from private.emails;
