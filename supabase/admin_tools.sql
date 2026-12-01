-- ============================================================================
-- ANIMAL CARDS : outils admin (dons, restock)
-- À exécuter après supabase/promo_codes.sql. Additif et réexécutable.
-- ============================================================================

-- Liste des joueurs (pour choisir un destinataire)
create or replace function public.admin_players(p_pass text, p_q text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if not _admin_ok(p_pass) then raise exception 'Mot de passe incorrect.'; end if;
  select coalesce(jsonb_agg(t), '[]'::jsonb) into v from (
    select p.id, p.username, p.balance, p.luck,
           (select count(*) from card_instances ci where ci.owner_id = p.id) as cards
    from profiles p
    where p_q is null or p_q = '' or p.username ilike '%' || p_q || '%'
    order by p.username limit 200) t;
  return v;
end $$;

-- Donne un booster (cartes) à un joueur. Renvoie la liste des cartes obtenues.
create or replace function public._admin_give_pack(p_uid uuid, p_tier smallint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  cfg public.settings := _cfg();
  p public.profiles; r public.rarities;
  w numeric[]; v_rarity int; v_card text; v_cards jsonb := '[]'::jsonb; i int;
begin
  select * into p from profiles pr where pr.id = p_uid;
  if not found then return '[]'::jsonb; end if;
  if (select count(*) from card_instances where owner_id = p_uid) + cfg.cards_per_pack > cfg.max_cards then
    return '[]'::jsonb;
  end if;
  select * into r from rarities where id = p_tier;
  if not found then return '[]'::jsonb; end if;
  w := _luck_weights(r.pack_weights, p.luck, 3);
  for i in 1..cfg.cards_per_pack loop
    v_rarity := _pick(w);
    if i = cfg.cards_per_pack then v_rarity := greatest(v_rarity, p_tier); end if;
    select id into v_card from cards where rarity = v_rarity order by random() limit 1;
    v_cards := v_cards || jsonb_build_array(_grant_card(p_uid, v_card, 'booster'));
  end loop;
  return v_cards;
end $$;

-- Don générique : p_target = 'me' | 'all' | 'one' (avec p_username)
create or replace function public.admin_grant(
  p_pass text, p_target text, p_username text default null,
  p_coins bigint default 0, p_tier smallint default null, p_card text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := _uid();
  v_ids uuid[];
  v_player uuid;
  v_cards jsonb := '[]'::jsonb;
  v_one jsonb;
  v_n int := 0;
begin
  if not _admin_ok(p_pass) then raise exception 'Mot de passe incorrect.'; end if;
  if coalesce(p_coins, 0) < 0 then raise exception 'Montant invalide.'; end if;
  if p_card is not null and not exists (select 1 from cards c where c.id = p_card) then
    raise exception 'Carte inconnue.';
  end if;

  if p_target = 'me' then
    v_ids := array[v_uid];
  elsif p_target = 'all' then
    select array_agg(t.id) into v_ids from (select p.id from profiles p limit 500) t;
  else
    select array_agg(p.id) into v_ids
      from profiles p
     where lower(p.username) = lower(coalesce(p_username, ''));
    if v_ids is null then raise exception 'Joueur introuvable.'; end if;
  end if;

  foreach v_player in array coalesce(v_ids, array[]::uuid[]) loop
    if coalesce(p_coins, 0) > 0 then perform _add_money(v_player, p_coins); end if;
    if p_card is not null then perform _grant_card(v_player, p_card, 'booster'); end if;
    if p_tier is not null then
      v_one := _admin_give_pack(v_player, p_tier);
      if p_target = 'me' then v_cards := v_one; end if;
    end if;
    v_n := v_n + 1;
  end loop;

  return jsonb_build_object('ok', true, 'players', v_n, 'coins', coalesce(p_coins, 0),
    'tier', p_tier, 'card', p_card, 'cards', v_cards);
end $$;

-- Restock : met le stock d'une rareté de booster pour toutes les boutiques.
-- p_stock null = stock illimité.
create or replace function public.admin_restock(
  p_pass text, p_tier smallint, p_stock integer default null, p_price integer default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not _admin_ok(p_pass) then raise exception 'Mot de passe incorrect.'; end if;
  update shop_offers
     set stock = p_stock,
         price = coalesce(p_price, price)
   where tier = p_tier;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'updated', n, 'tier', p_tier, 'stock', p_stock);
end $$;

revoke execute on function public.admin_players(text, text),
  public.admin_grant(text, text, text, bigint, smallint, text),
  public.admin_restock(text, smallint, integer, integer) from public, anon;
grant execute on function public.admin_players(text, text),
  public.admin_grant(text, text, text, bigint, smallint, text),
  public.admin_restock(text, smallint, integer, integer) to authenticated;
