Hooks.on("init", ()=>{
	console.log("Start")
	let WFRP4E = game.wfrp4e.config
	
	WFRP4E.magicLores["air element"] = "Air element"
	WFRP4E.magicLores["water element"] = "Water element"
	WFRP4E.magicLores["earth element"] = "Earth element"
	WFRP4E.magicLores["fire element"] = "Fire element"
	WFRP4E.magicLores["merged elements"] = "Merged elements"
	
	
	WFRP4E.magicWind["air element"] = "Air element"
	WFRP4E.magicWind["water element"] = "Water element"
	WFRP4E.magicWind["earth element"] = "Earth element"
	WFRP4E.magicWind["fire element"] = "Fire element"
	WFRP4E.magicWind["merged elements"] = "Merged elements"
	
	
	WFRP4E.loreEffects["air element"] = {
		name:"Lore of Air Element", 
		img: "modules/wfrp4-nippon-by-dakuseiba/icons/spells/air_spell_icon.png", 
		flags:{
			wfrp4e:{
				lore: true,
			}
		},
		system:{
			transferData: {
				type: "document",
				documentType: "Item"
			},
			scriptData: [
				{
					trigger: "computeApplyDamageModifiers",
					label: "@effect.name",
					script: `
						args.modifiers.ap.ignored += args.modifiers.ap.metal;
						args.modifiers.ap.ignored += args.modifiers.ap.nonmetal;
						args.modifiers.ap.ignored += args.modifiers.ap.shield;
						args.modifiers.ap.ignored += args.modifiers.ap.magical;
						args.modifiers.ap.details.push("<strong>" + this.effect.name + "</strong>: Ignore AP (" + args.modifiers.ap.ignored + ")");
					`
				}
			]
		}
	}
	
	WFRP4E.loreEffects["water element"] = {
		name:"Lore of Water Element", 
		img: "modules/wfrp4-nippon-by-dakuseiba/icons/spells/water_spell_icon.png",
		flags:{
			wfrp4e:{
				lore: true,
			}
		},
		system:{
			transferData: {
				type: "target"
			},
			scriptData: [
				{
					trigger: "immediate",
					label: "@effect.name",
					script: `this.actor.addCondition("fatigued")`,
					options: {
							deleteEffect: true
					}
				}
			]
		}
	}
	
	WFRP4E.loreEffects["fire element"] = {
		name:"Lore of Fire Element", 
		img: "modules/wfrp4-nippon-by-dakuseiba/icons/spells/fire_spell_icon.png",
		flags: {
			wfrp4e: {
				lore: true,
			}
		},
		system: {
			transferData: {
				type: "target"
			},
			scriptData: [
				{
					trigger: "immediate",
					label: "@effect.name",
					script: `this.actor.addCondition("ablaze")`,
					options: {
						deleteEffect: true
					}
				}
			]
		},
		flags: {
			wfrp4e: {
				lore: true,
			}
		},
	}
	
	WFRP4E.loreEffects["earth element"] = {
		name:"Lore of Earth Element", 
		img: "modules/wfrp4-nippon-by-dakuseiba/icons/spells/earth_spell_icon.png",
		flags: {
			wfrp4e: {
				lore: true,
			}
		},
		system:{
			transferData:{
				type: "target"
			},
			scriptData:[
				{
					trigger: "immediate",
					label: "@effect.name",
					script: `
						const rt = game.wfrp4e?.remoteTests;
						rt.skillTest(this.actor, "NAME.Endurance", {difficulty:"average"}).then(result =>{
							if(result.outcome === "failure"){
								this.actor.addCondition("prone");
							}
						})
					`,
					options:{
						deleteEffect: true
					}
				}
			]
		}
	}
	
	WFRP4E.loreEffectDescriptions["air element"] = "Zaklęcia z Żywiołu Powietrza towarzyszą smugi pary i zapach ozonu. Zaklęcia powodujące obrażenia ignorują punkty pancerza (AP) celu, z wyjątkiem tych z talentem <b>Magia (Heavens)</b> lub <b>Żywiołu (Air Element)</b>. Dodatkowo, będąc na otwartej, wietrznej przestrzeni, zwłaszcza w wysokich górach, Elementalista automatycznie otrzymuje +10 do wszelkich testów rzucania z Żywiołu Powietrza."
	WFRP4E.loreEffectDescriptions["water element"] = "Obecność Elementalisty Wody może ujawnić zapach wody morskiej i duszne, wilgotne powietrze nawet w południe na pustyni. W pobliżu dużych zbiorników wodnych, zarówno na powierzchni, jak i pod ziemią, Elementalista otrzymuje premię +10 do dowolnego testu rzucania zaklęć z Żywiołu Wody. Każdy żywy cel zaklęć z Żwyiołu Wody, zmuszony do walki z lodowatą wodą, ograniczeniami ruchu i oddychaniem, musi przejść test <b>Difficult (-10) Endurance</b> lub otrzyma stan Zmęczenia @Condition[Fatigued]."
	WFRP4E.loreEffectDescriptions["fire element"] = "Najbardziej zabójczy i niszczycielski ze wszystkich żywiołów, Ogień, podgrzewa powietrze i topi przedmioty. Każde zaklęcie powodujące obrażenia dodaje celom Stan Podpalenia @Condition[Ablaze], chyba że posiadają talent Magia (Fire) lub Żywioł (Fire Element). Otoczony dużymi źródłami płomieni, takimi jak wulkany, lawa, ognie lub duży piec, np. w kuźni, Elementalista otrzymuje premię +10 do wszystkich testów zaklęć rzucanych z Żywiołu Ognia."
	WFRP4E.loreEffectDescriptions["earth element"] = "Nie musisz widzieć Magii Ziemi, żeby wiedzieć, że masz z nią do czynienia. Trzęsienie, pękanie ziemi i miażdżenie skał towarzyszą temu żywiołowi. Każde zaklęcie zadające obrażenia wymaga od celu zdania testu <b>Average (+20) Endurance</b> lub uzyska stan Powalenia @Condition[Prone]. Elementalista otrzymuje +10 do wszystkich testów rzucania zaklęć z Żywiołu Ziemi, będąc w bezpośrednim kontakcie z dużymi masami skalnymi, np. w jaskiniach, przełęczach górskich czy kopalniach."
	WFRP4E.loreEffectDescriptions["merged elements"] = "Umiejętność łączenia żywiołów wymaga wielu lat dokładnych badań i prób, a także doskonałego opanowania wszystkich czterech żywiołów (Air, Earth, Fire, Water). Ze względu na moc tych zaklęć, za każdym razem, gdy wyrzucisz Gniew Żywiołów @UUID[Compendium.wfrp4-nippon-by-dakuseiba.tables.RollTable.DkjijDW3NIk2uFH1]{Minor Wrath of The Elements} zamieniasz go na Większy Gniew Żywiołów @UUID[Compendium.wfrp4-nippon-by-dakuseiba.tables.RollTable.s3noRToTn1qyUKdE]{Major Wrath of The Elements}."
	
	let config = {	
		weaponQualities:{
			magical: "Magical",
			gromril: "Gromril",
			ithilmar: "Ithilmar",
			silver: "Silver",
			hide: "Hide",
		},
		
		qualityDescriptions:{
			magical: "That weapon is magicial.",
			gromril: "Gromril",
			ithilmar: "Ithilmar",
			silver: "Silver",
			hide:"Broń jest ukryta i prawie niemożliwa do wykrycia.",
		},
		
		propertyHasValue: {
            magical: false,
            gromril: false,
            ithilmar: false,
            silver: false,
			hide:false,
        },	
	}
	
    foundry.utils.mergeObject(game.wfrp4e.config, config)
	
	console.log("[wfrp4-Nippon] Completed Loading")
	
	/*
	if(typeof WFRP_Utility !== "undefinded"){
		Object.defineProperty(ActorWfrp4e.prototype, "advantageGroup", {
            get: function () {
				console.log("[NEW ADVANTAGE]")
				console.log(this)
                // Trzy grupy: Players (1), Neutrals (0), Enemies (-1)
                if (this.hasPlayerOwner || this.token.disposition === 1) {
                    return "players";
                } else if (this.token.disposition === 0) {
                    return "neutrals"; // Nowa grupa neutralnych!
                } else {
                    return "enemies";
                }
            },
            configurable: true // Pozwala na kolejne nadpisanie w przyszłości
        });
		
		WFRP_Utility.updateGroupAdvantage = async function({players=undefined, neutrals=undefined, enemies=undefined}){
			if (!game.user.isGM)
			{
			  game.socket.emit("system.wfrp4e", {type : "changeGroupAdvantage", payload : {players, neutrals, enemies}});
			}
			else 
			{
			  let advantage = game.settings.get("wfrp4e", "groupAdvantageValues");
			  if (Number.isNumeric(players))
				advantage.players = players;
			  if (Number.isNumeric(neutrals))
				advantage.neutrals = neutrals;
			  if (Number.isNumeric(enemies))
				advantage.enemies = enemies;
			
			  return game.settings.set("wfrp4e", "groupAdvantageValues", advantage)
			}
		};
	}
	*/
})

Hooks.on("deleteCombat", async(combat) => {
	if (!game.user.isUniqueGM)
		return

	if (game.settings.get("wfrp4e","useGroupAdvantage")) {
		await WFRP_Utility.updateGroupAdvantage({players : 0, neutrals : 0, enemies : 0});
	} 

	for (let turn of combat.turns) {
		turn.actor.update({ "system.status.advantage.value": 0 }, {skipGroupAdvantage: true});
		await turn.actor.runEffects("endCombat", combat);
	}
})

/*
Hooks.on("updateCombat", async (combat, updateData) => {
	if(!game.settings.get("wfrp4e", "useGroupAdvantage"))
		return;

	// Sprawdź, czy zmieniła się runda
	if (updateData.round !== undefined) {
		console.log(`🔄 Zakończono rundę ${combat.round}. Sprawdzanie grupowych przewag...`);

    // Pobierz wszystkich uczestników walki
    let combatants = combat.combatants.filter(c => c.actor && !c.defeated); // Usuwa martwych

    // Grupowanie postaci według drużyn (players vs NPC)
    let advantage = game.settings.get("wfrp4e","groupAdvantageValues");
    let teams = {
      players: [],
      neutrals: [],
	  enemies: []
    };

    combatants.forEach(combatant => {
      let token = combatant.token;
      let actor = combatant.actor;
      if (!actor || !token) return;

      // Sprawdzenie, czy to postać gracza czy NPC
      if (actor.hasPlayerOwner || token.disposition == 1) {
        teams.players.push(actor);
      } else if(token.disposition == 0){
        teams.neutrals.push(actor);
      }
	  else{
		  teams.enemies.push(actor);
	  }
    });

    // Funkcja sprawdzająca, czy w grupie przynajmniej 2 postacie mają "Drilled"
    async function applyDrilledAdvantage(group, advantage, teamIndex) {
      let drilledMembers = group.filter(actor => 
        actor.items.some(item => item.type === "talent" && item.name.toLowerCase() === "drilled")
      );

      if (drilledMembers.length >= 2) {
        console.log(`🛡️ Grupa ${group === teams.players ? "Players" : group === teams.neutrals ? "Nuetrals" : "Enemies"} spełnia warunki talentu "Drilled". Dodajemy przewagę.`);
		
        // Dodaj 1 punkt przewagi do każdej postaci w grupie
		if(teamIndex == 1){	
			advantage.players += 1;
		} else if(teamIndex == 2){
			advantage.neutrals += 1;
		}
		else{
			advantage.enemies += 1;
		}

        ui.notifications.info(`Drużyna ${group === teams.players ? "Players" : group === teams.neutrals ? "Nuetrals" : "Enemies"} otrzymuje +1 przewagi dzięki talentowi "Drilled"!`);
      }
    }

    // Sprawdzenie warunków i dodanie przewagi
    await applyDrilledAdvantage(teams.players, advantage, 1);
    await applyDrilledAdvantage(teams.neutrals, advantage, 2);
    await applyDrilledAdvantage(teams.enemies, advantage, 3);
	game.settings.set("wfrp4e","groupAdvantageValues", advantage);
  }
});

Hooks.on("renderCombatTracker", (app, html, options) => {
	console.log("[RENDER COMBAT TRACKER]")
	console.log(app)
	console.log(html)
	console.log(options)
	
    let advantage = game.settings.get("wfrp4e", "groupAdvantageValues");
      let element = 
      $(`
      <div class="advantage-groups">
      <div class="advantage-group">
      <label>${game.i18n.localize("Players")}</label>
      <input data-group="players" type="number" value=${advantage.players}>
      </div>

      <div class="advantage-group">
      <label>${game.i18n.localize("Neutrals")}</label>
      <input data-group="neutrals" ${game.user.isGM ? "" : "disabled"} type="number" value=${advantage.neutrals}>
      </div>
	  
      <div class="advantage-group">
      <label>${game.i18n.localize("Enemies")}</label>
      <input data-group="enemies" ${game.user.isGM ? "" : "disabled"} type="number" value=${advantage.enemies}>
      </div>
      </div>
      `);


      element.find("input").on("focus", ev => {
        ev.target.select();
      });

      element.find("input").on("change", async ev => {
        let group = ev.currentTarget.dataset.group;
        let value = Number(ev.currentTarget.value || 0);
        WFRP_Utility.updateGroupAdvantage({[`${group}`] : value});
      });
		
		html.find(".advantage-group").remove();
      element.insertAfter(html.find(".combat-tracker-header"));
});
*/
