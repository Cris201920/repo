// data/skillmods/index.js - lista de módulos de habilidades (camada modular, 6.46). Para adicionar um conjunto novo de habilidades:
// crie data/skillmods/<nome>.js no formato de angelic.js e acrescente aqui. O registro em data/skills.js valida e rejeita entradas inválidas.
import angelic from "./angelic.js";
import tensura from "./tensura.js";   // 10.x: magias do Tensura que faltavam
import guia from "./guia.js";         // 8.31: magias aspectuais e espirituais do guia
import artes from "./artes.js";       // 8.31: artes de luta (gastam stamina)
import unicas from "./unicas.js";     // 8.31: habilidades únicas do guia que faltavam
export const SKILL_MODULES = [angelic, tensura, guia, artes, unicas];
