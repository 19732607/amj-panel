-- Ensayo transaccional. No deja decisiones ni cambia los movimientos originales.
do $$
declare u uuid:=gen_random_uuid();p record; n int:=0;
begin
 begin
 perform public.amj_finance_igdrasil_panel_qa('sincronizar');
 raise exception 'Se permitió el acceso sin administrador';
 exception when insufficient_privilege then null;end;
 begin
 for p in select * from amj_igdrasil_qa.propuestas where estado='propuesto' loop
 perform amj_igdrasil_qa.decidir(u,'conciliar',p.movimiento,p.documento,p.huella,null);
 n:=n+1;
 begin perform amj_igdrasil_qa.decidir(u,'conciliar',p.movimiento,p.documento,p.huella,null);
 raise exception 'Se aceptó un duplicado';exception when others then if sqlerrm<>'STALE' then raise;end if;end;
 end loop;
 if n<>2 or (select count(*) from amj_igdrasil_qa.propuestas where estado='conciliado')<>2 then raise exception 'No cuadran los dos documentos';end if;
 if (select count(*) from amj_igdrasil_qa.propuestas where estado='sin asignar' and abs(centimos)=1000)<>2 then raise exception 'Gasto y devolución mezclados';end if;
 update amj_igdrasil_qa.movimientos set centimos=centimos+1 where referencia='QA-501';
 if not exists(select from amj_igdrasil_qa.propuestas where estado='revisar' and referencia='QA-501') then raise exception 'Corrección inadvertida';end if;
 for p in select * from amj_igdrasil_qa.propuestas where decision is not null loop
 perform amj_igdrasil_qa.decidir(u,'reabrir',p.movimiento,p.documento,p.huella,p.decision);end loop;
 if exists(select from amj_igdrasil_qa.propuestas where decision is not null or (referencia='QA-501' and estado<>'sin asignar')) then raise exception 'Error al reabrir';end if;
 insert into amj_igdrasil_qa.facturas select 'SIM-DUP',tipo,referencia,fecha,moneda,importe_ct from amj_igdrasil_qa.facturas where numero='SIM-C-001';
 if exists(select from amj_igdrasil_qa.propuestas where referencia='QA-500' and estado<>'sin asignar') then raise exception 'Referencia ambigua';end if;
 raise exception using errcode='ZX002',message='deshacer';
 exception when sqlstate 'ZX002' then null;end;
end $$;
select count(*) filter(where estado='propuesto') propuestas, count(*) filter(where decision is not null) pendientes_revertir,sum(centimos) saldo_ct from amj_igdrasil_qa.propuestas;