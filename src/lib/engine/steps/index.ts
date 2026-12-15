// Importing this module registers every built-in step type.
// To add a new type: create ./my-step.ts calling registerStep(...) and import it here.
import "./http";
import "./transform";
import "./condition";
import "./delay";
import "./notify";
import "./log";
