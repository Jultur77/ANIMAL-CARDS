-- ============================================================================
-- ANIMAL CARDS : codes promo + panneau admin
-- À exécuter UNE FOIS dans Supabase → SQL Editor. Additif : ne touche à rien
-- de l'existant. Rejouable sans risque (if not exists / create or replace).
-- ============================================================================

create table if not exists public.promo_codes (
  code          text primary key,
  coins         bigint not null default 0 check (coins >= 0),
  booster_tier  smallint references public.rarities(id),
  max_uses      integer check (max_uses is null or max_uses > 0),
  uses          integer not null default 0,
  active        boolean not null default true,
  note          text,
  created_at    timestamptz not null default now()
);

create table if not exists public.promo_redemptions (
  code        text not null references public.promo_codes(code) on delete cascade,
  player_id   uuid not null references public.profiles(id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  primary key (code, player_id)
);

alter table public.promo_codes       enable row level security;
alter table public.promo_redemptions enable row level security;

-- ---------------------------------------------------------------------------
-- Utilitaire : mot de passe du panneau admin (change-le ici si tu veux)
-- ---------------------------------------------------------------------------
create or replace function public._admin_ok(p_pass text) returns boolean
language sql immutable as $$ select lower(coalesce(p_pass, '')) = 'poulet77' $$;

-- ---------------------------------------------------------------------------
-- Utilisation d'un code par le joueur connecté
-- Renvoie { ok, coins, cards, tier, balance, luck, message }
-- ---------------------------------------------------------------------------
create or replace function public.redeem_code(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := _uid();
  cfg public.settings := _cfg();
  c public.promo_codes;
  p public.profiles;
  r public.rarities;
  v_weights numeric[];
  v_rarity int; v_card text; v_cards jsonb := '[]'::jsonb;
  v_res jsonb; i int;
begin
  if p_code is null or length(btrim(p_code)) = 0 then
    raise exception 'Entre un code.';
  end if;
  select * into c from promo_codes where lower(code) = lower(btrim(p_code)) for update;
  if not found or not c.active then raise exception 'Ce code n''existe pas ou n''est plus actif.'; end if;
  if c.max_uses is not null and c.uses >= c.max_uses then raise exception 'Ce code a été entièrement utilisé.'; end if;
  if exists (select 1 from promo_redemptions where code = c.code and player_id = v_uid) then
    raise exception 'Tu as déjà utilisé ce code.';
  end if;

  p := _lock_profile(v_uid);
  perform _rate_limit(v_uid, 'code', 8, 60);

  insert into promo_redemptions (code, player_id) values (c.code, v_uid);
  update promo_codes set uses = uses + 1 where code = c.code;

  if c.coins > 0 then
    perform _add_money(v_uid, c.coins);
  end if;

  if c.booster_tier is not null then
    if (select count(*) from card_instances where owner_id = v_uid) + cfg.cards_per_pack > cfg.max_cards then
      raise exception 'Ta collection est pleine (% cartes maximum).', cfg.max_cards;
    end if;
    select * into r from rarities where id = c.booster_tier;
    v_weights := _luck_weights(r.pack_weights, p.luck, 3);
    for i in 1..cfg.cards_per_pack loop
      v_rarity := _pick(v_weights);
      if i = cfg.cards_per_pack then v_rarity := greatest(v_rarity, c.booster_tier); end if;
      select id into v_card from cards where rarity = v_rarity order by random() limit 1;
      v_cards := v_cards || jsonb_build_array(_grant_card(v_uid, v_card, 'booster'));
    end loop;
  end if;

  select jsonb_build_object(
    'ok', true, 'code', c.code, 'coins', c.coins,
    'tier', c.booster_tier, 'cards', v_cards,
    'balance', pr.balance, 'luck', pr.luck,
    'message', case
      when c.coins > 0 and c.booster_tier is not null then 'Code accepté : pièces et booster offerts.'
      when c.booster_tier is not null then 'Code accepté : booster offert.'
      else 'Code accepté : pièces créditées.' end
  ) into v_res
  from profiles pr where pr.id = v_uid;

  return v_res;
end $$;

-- ---------------------------------------------------------------------------
-- Panneau admin (protégé par le mot de passe)
-- ---------------------------------------------------------------------------
create or replace function public.admin_overview(p_pass text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if not _admin_ok(p_pass) then raise exception 'Mot de passe incorrect.'; end if;
  select jsonb_build_object(
    'players', (select count(*) from profiles),
    'cards', (select count(*) from card_instances),
    'coins', (select coalesce(sum(balance), 0) from profiles),
    'packs', (select count(*) from pack_openings),
    'packs_24h', (select count(*) from pack_openings where created_at > now() - interval '24 hours'),
    'codes', (select count(*) from promo_codes),
    'redemptions', (select count(*) from promo_redemptions),
    'top', coalesce((select jsonb_agg(t) from (
        select username, balance, luck,
               (select count(*) from card_instances ci where ci.owner_id = p.id) as cards
        from profiles p order by balance desc limit 10) t), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(t) from (
        select username, tier, price, po.created_at as created_at
        from pack_openings po join profiles p on p.id = po.player_id
        order by po.created_at desc limit 10) t), '[]'::jsonb)
  ) into v;
  return v;
end $$;

create or replace function public.admin_codes(p_pass text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if not _admin_ok(p_pass) then raise exception 'Mot de passe incorrect.'; end if;
  select coalesce(jsonb_agg(t), '[]'::jsonb) into v from (
    select code, coins, booster_tier, max_uses, uses, active, note,
           (select count(*) from promo_redemptions pr where pr.code = pc.code) as redeemed
    from promo_codes pc order by pc.created_at desc) t;
  return v;
end $$;

create or replace function public.admin_create_code(
  p_pass text, p_code text, p_coins bigint default 0,
  p_tier smallint default null, p_max integer default null, p_note text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.promo_codes;
begin
  if not _admin_ok(p_pass) then raise exception 'Mot de passe incorrect.'; end if;
  if p_code is null or length(btrim(p_code)) < 3 then raise exception 'Code trop court (3 caractères minimum).'; end if;
  insert into promo_codes (code, coins, booster_tier, max_uses, note)
  values (upper(btrim(p_code)), coalesce(p_coins, 0), p_tier, p_max, p_note)
  on conflict (code) do update
    set coins = excluded.coins, booster_tier = excluded.booster_tier,
        max_uses = excluded.max_uses, note = excluded.note, active = true
  returning * into c;
  return to_jsonb(c);
end $$;

create or replace function public.admin_toggle_code(p_pass text, p_code text, p_active boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.promo_codes;
begin
  if not _admin_ok(p_pass) then raise exception 'Mot de passe incorrect.'; end if;
  update promo_codes set active = p_active where code = p_code returning * into c;
  if not found then raise exception 'Code introuvable.'; end if;
  return to_jsonb(c);
end $$;

-- ---------------------------------------------------------------------------
-- Les 10 codes de départ
-- ---------------------------------------------------------------------------
insert into public.promo_codes (code, coins, booster_tier, max_uses, note) values
  ('BIENVENUE',   500,  null, null, 'Cadeau de bienvenue'),
  ('POULET',        0,  0,    null, 'Booster Commun offert'),
  ('FRUITS',      800,  null, null, 'Bonus fruits'),
  ('ANIMAL',        0,  1,    500,  'Booster Peu commun offert'),
  ('PLUME',      1200,  null, null, 'Bonus plume'),
  ('JUNGLE',        0,  2,    200,  'Booster Rare offert'),
  ('FEUILLE',    2000,  null, null, 'Bonus feuille'),
  ('LAIT',        500,  2,    100,  'Pièces + booster Rare'),
  ('FERME',       750,  null, null, 'Bonus ferme'),
  ('SECRET',        0,  3,     25,  'Booster Épique, réservé aux plus rapides')
on conflict (code) do update
  set coins = excluded.coins, booster_tier = excluded.booster_tier,
      max_uses = excluded.max_uses, note = excluded.note, active = true;

-- Droits : uniquement les nouvelles RPC, pour les joueurs connectés
revoke execute on function public.redeem_code(text),
  public.admin_overview(text), public.admin_codes(text),
  public.admin_create_code(text, text, bigint, smallint, integer, text),
  public.admin_toggle_code(text, text, boolean) from public, anon;
grant execute on function public.redeem_code(text) to authenticated;
grant execute on function public.admin_overview(text), public.admin_codes(text),
  public.admin_create_code(text, text, bigint, smallint, integer, text),
  public.admin_toggle_code(text, text, boolean) to authenticated;
