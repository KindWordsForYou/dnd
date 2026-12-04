"""The 2024 conditions. The wiki has no page for them, so the text is bundled here.

Text from the System Reference Document 5.2.1 by Wizards of the Coast LLC, licensed under CC-BY-4.0
(https://creativecommons.org/licenses/by/4.0/).
"""
SRD_URL = "https://www.dndbeyond.com/srd"
# exact wording the SRD asks for (SRD 5.2.1, page 1)
ATTRIBUTION = ('<p><em>This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by '
               'Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under '
               'the Creative Commons Attribution 4.0 International License, available at '
               'https://creativecommons.org/licenses/by/4.0/legalcode.</em></p>')

# name -> [(effect, text)]
CONDITIONS = {
    "Blinded": [
        ("Can't See", "You can't see and automatically fail any ability check that requires sight."),
        ("Attacks Affected", "Attack rolls against you have Advantage, and your attack rolls have Disadvantage."),
    ],
    "Charmed": [
        ("Can't Harm the Charmer", "You can't attack the charmer or target the charmer with damaging abilities or magical effects."),
        ("Social Advantage", "The charmer has Advantage on any ability check to interact with you socially."),
    ],
    "Deafened": [
        ("Can't Hear", "You can't hear and automatically fail any ability check that requires hearing."),
    ],
    "Exhaustion": [
        ("Exhaustion Levels", "This condition is cumulative. Each time you receive it, you gain 1 Exhaustion level. "
                              "You die if your Exhaustion level is 6."),
        ("D20 Tests Affected", "When you make a D20 Test, the roll is reduced by 2 times your Exhaustion level."),
        ("Speed Reduced", "Your Speed is reduced by a number of feet equal to 5 times your Exhaustion level."),
        ("Removing Exhaustion Levels", "Finishing a Long Rest removes 1 of your Exhaustion levels. "
                                       "When your Exhaustion level reaches 0, the condition ends."),
    ],
    "Frightened": [
        ("Ability Checks and Attacks Affected", "You have Disadvantage on ability checks and attack rolls while the "
                                                "source of fear is within line of sight."),
        ("Can't Approach", "You can't willingly move closer to the source of fear."),
    ],
    "Grappled": [
        ("Speed 0", "Your Speed is 0 and can't increase."),
        ("Attacks Affected", "You have Disadvantage on attack rolls against any target other than the grappler."),
        ("Movable", "The grappler can drag or carry you when it moves, but every foot of movement costs it 1 extra "
                    "foot unless you are Tiny or two or more sizes smaller than it."),
    ],
    "Incapacitated": [
        ("Inactive", "You can't take any action, Bonus Action, or Reaction."),
        ("No Concentration", "Your Concentration is broken."),
        ("Speechless", "You can't speak."),
        ("Surprised", "If you're Incapacitated when you roll Initiative, you have Disadvantage on the roll."),
    ],
    "Invisible": [
        ("Surprise", "If you're Invisible when you roll Initiative, you have Advantage on the roll."),
        ("Concealed", "You aren't affected by any effect that requires its target to be seen unless the effect's "
                      "creator can somehow see you. Any equipment you are wearing or carrying is also concealed."),
        ("Attacks Affected", "Attack rolls against you have Disadvantage, and your attack rolls have Advantage. If a "
                             "creature can somehow see you, you don't gain this benefit against that creature."),
    ],
    "Paralyzed": [
        ("Incapacitated", "You have the Incapacitated condition."),
        ("Speed 0", "Your Speed is 0 and can't increase."),
        ("Saving Throws Affected", "You automatically fail Strength and Dexterity saving throws."),
        ("Attacks Affected", "Attack rolls against you have Advantage."),
        ("Automatic Critical Hits", "Any attack roll that hits you is a Critical Hit if the attacker is within 5 feet of you."),
    ],
    "Petrified": [
        ("Turned to Inanimate Substance", "You are transformed, along with any nonmagical objects you are wearing and "
                                          "carrying, into a solid inanimate substance (usually stone). Your weight "
                                          "increases by a factor of ten, and you cease aging."),
        ("Incapacitated", "You have the Incapacitated condition."),
        ("Speed 0", "Your Speed is 0 and can't increase."),
        ("Attacks Affected", "Attack rolls against you have Advantage."),
        ("Saving Throws Affected", "You automatically fail Strength and Dexterity saving throws."),
        ("Resist Damage", "You have Resistance to all damage."),
        ("Poison Immunity", "You have Immunity to the Poisoned condition."),
    ],
    "Poisoned": [
        ("Ability Checks and Attacks Affected", "You have Disadvantage on attack rolls and ability checks."),
    ],
    "Prone": [
        ("Restricted Movement", "Your only movement options are to crawl or to spend an amount of movement equal to "
                                "half your Speed (round down) to right yourself and thereby end the condition. If "
                                "your Speed is 0, you can't right yourself."),
        ("Attacks Affected", "You have Disadvantage on attack rolls. An attack roll against you has Advantage if the "
                             "attacker is within 5 feet of you. Otherwise, that attack roll has Disadvantage."),
    ],
    "Restrained": [
        ("Speed 0", "Your Speed is 0 and can't increase."),
        ("Attacks Affected", "Attack rolls against you have Advantage, and your attack rolls have Disadvantage."),
        ("Saving Throws Affected", "You have Disadvantage on Dexterity saving throws."),
    ],
    "Stunned": [
        ("Incapacitated", "You have the Incapacitated condition."),
        ("Saving Throws Affected", "You automatically fail Strength and Dexterity saving throws."),
        ("Attacks Affected", "Attack rolls against you have Advantage."),
    ],
    "Unconscious": [
        ("Inert", "You have the Incapacitated and Prone conditions, and you drop whatever you're holding. When this "
                  "condition ends, you remain Prone."),
        ("Speed 0", "Your Speed is 0 and can't increase."),
        ("Attacks Affected", "Attack rolls against you have Advantage."),
        ("Saving Throws Affected", "You automatically fail Strength and Dexterity saving throws."),
        ("Automatic Critical Hits", "Any attack roll that hits you is a Critical Hit if the attacker is within 5 feet of you."),
        ("Unaware", "You're unaware of your surroundings."),
    ],
}


def condition_entries():
    out = []
    for name, effects in CONDITIONS.items():
        body = "".join(f"<p><strong>{k}.</strong> {v}</p>" for k, v in effects)
        html = f"<p>While you have the {name} condition, you experience the following effect{'s' if len(effects) > 1 else ''}.</p>{body}{ATTRIBUTION}"
        out.append({"id": "condition/" + name.lower(), "type": "rule", "group": "Conditions", "name": name,
                    "url": SRD_URL, "source": "Free Rules (SRD 5.2.1)", "html": html})
    return out
